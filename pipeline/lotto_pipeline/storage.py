"""Idempotent JSON storage and JSON Schema validation helpers."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Iterable

import jsonschema

from lotto_pipeline.models import DrawRecord, FullDrawRecord


def write_json_atomic(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def _strip_ignored_keys(obj: object, ignore_keys: set[str]) -> object:
    if isinstance(obj, dict):
        return {
            k: _strip_ignored_keys(v, ignore_keys)
            for k, v in obj.items()
            if k not in ignore_keys
        }
    if isinstance(obj, list):
        return [_strip_ignored_keys(v, ignore_keys) for v in obj]
    return obj


def write_json_if_changed(
    path: Path,
    data: object,
    ignore_keys: tuple[str, ...] = ("generated_at", "captured_at"),
) -> bool:
    """Write JSON atomically only if content changed (ignoring volatile timestamp keys)."""
    if path.exists():
        try:
            existing = json.loads(path.read_text(encoding="utf-8"))
            ignored = set(ignore_keys)
            if _strip_ignored_keys(existing, ignored) == _strip_ignored_keys(data, ignored):
                return False
        except (ValueError, OSError):
            pass
    write_json_atomic(path, data)
    return True


def validate_with_schema(data: dict, schema_path: Path) -> None:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    jsonschema.validate(instance=data, schema=schema)


def load_all_draws(data_dir: Path) -> list[DrawRecord]:
    draws_dir = data_dir / "draws"
    if not draws_dir.exists():
        return []
    by_date: dict[str, DrawRecord] = {}
    for path in sorted(draws_dir.glob("*.json")):
        raw = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(raw, list):
            continue
        for item in raw:
            rec = DrawRecord.model_validate(item)
            by_date[rec.draw_date] = rec
    return sorted(by_date.values(), key=lambda d: d.draw_date)


def _records_agree(a: DrawRecord, b: DrawRecord) -> bool:
    return (
        a.first == b.first
        and a.last2 == b.last2
        and sorted(a.last3) == sorted(b.last3)
        and sorted(a.front3) == sorted(b.front3)
    )


def merge_draw(existing: DrawRecord | None, incoming: DrawRecord) -> DrawRecord:
    """Merge an incoming draw record idempotently into existing record."""
    if existing is None:
        return incoming

    # Already finalized from same source: keep existing unless incoming adds verification
    combined_sources = sorted(set(existing.sources) | set(incoming.sources))

    # Partial -> final upgrade
    if existing.status in ("scheduled", "partial") and incoming.status == "final":
        return incoming.model_copy(update={"sources": combined_sources})

    # Both complete: cross-check values
    if existing.status == "final" and incoming.status == "final":
        if _records_agree(existing, incoming):
            return existing.model_copy(update={"sources": combined_sources})
        # Conflict between two sources -> flag unverified
        return existing.model_copy(
            update={
                "status": "unverified",
                "sources": combined_sources,
                "note": f"Mismatch between {existing.sources} and {incoming.sources}",
            }
        )

    # Keep finalized over partial
    if existing.status == "final" and incoming.status == "partial":
        return existing

    # Otherwise accept newer incoming
    return incoming.model_copy(update={"sources": combined_sources})


def upsert_draws(data_dir: Path, incoming_draws: Iterable[DrawRecord]) -> list[DrawRecord]:
    """Idempotently upsert draws grouped by year into `data/draws/{YYYY}.json`."""
    existing_list = load_all_draws(data_dir)
    by_date: dict[str, DrawRecord] = {d.draw_date: d for d in existing_list}

    changed_years: set[int] = set()
    for inc in incoming_draws:
        prev = by_date.get(inc.draw_date)
        merged = merge_draw(prev, inc)
        if prev is None or merged.model_dump() != prev.model_dump():
            by_date[inc.draw_date] = merged
            changed_years.add(int(inc.draw_date[:4]))

    by_year: dict[int, list[DrawRecord]] = {}
    for rec in by_date.values():
        y = int(rec.draw_date[:4])
        by_year.setdefault(y, []).append(rec)

    for y in sorted(changed_years):
        year_draws = sorted(by_year[y], key=lambda d: d.draw_date)
        out_path = data_dir / "draws" / f"{y}.json"
        write_json_atomic(out_path, [d.to_schema_dict() for d in year_draws])

    return sorted(by_date.values(), key=lambda d: d.draw_date)


def load_all_full_draws(data_dir: Path) -> list[FullDrawRecord]:
    full_dir = data_dir / "draws_full"
    if not full_dir.exists():
        return []
    by_date: dict[str, FullDrawRecord] = {}
    for path in sorted(full_dir.glob("*.json")):
        raw = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(raw, list):
            continue
        for item in raw:
            rec = FullDrawRecord.model_validate(item)
            by_date[rec.draw_date] = rec
    return sorted(by_date.values(), key=lambda d: d.draw_date)


def upsert_full_draws(
    data_dir: Path, incoming_draws: Iterable[FullDrawRecord]
) -> list[FullDrawRecord]:
    """Idempotently upsert full 168-prize draws into `data/draws_full/{YYYY}.json`."""
    existing_list = load_all_full_draws(data_dir)
    by_date: dict[str, FullDrawRecord] = {d.draw_date: d for d in existing_list}

    changed_years: set[int] = set()
    for inc in incoming_draws:
        prev = by_date.get(inc.draw_date)
        if prev is None:
            by_date[inc.draw_date] = inc
            changed_years.add(int(inc.draw_date[:4]))
        else:
            merged_sources = sorted(set(prev.sources) | set(inc.sources))
            if merged_sources != prev.sources:
                by_date[inc.draw_date] = prev.model_copy(update={"sources": merged_sources})
                changed_years.add(int(inc.draw_date[:4]))

    by_year: dict[int, list[FullDrawRecord]] = {}
    for rec in by_date.values():
        y = int(rec.draw_date[:4])
        by_year.setdefault(y, []).append(rec)

    for y in sorted(changed_years):
        year_draws = sorted(by_year[y], key=lambda d: d.draw_date)
        out_path = data_dir / "draws_full" / f"{y}.json"
        write_json_atomic(out_path, [d.to_schema_dict() for d in year_draws])

    return sorted(by_date.values(), key=lambda d: d.draw_date)
