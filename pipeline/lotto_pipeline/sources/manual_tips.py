"""Manual YAML tips loader and source hit-rate tracker."""

from __future__ import annotations

from pathlib import Path
import yaml

from lotto_pipeline.models import DrawRecord

PRIZE_WIDTHS = {
    "last2": 2,
    "last3": 3,
    "front3": 3,
    "first6": 6,
}


def _normalize_nums(values: list | None, width: int) -> list[str]:
    if not values:
        return []
    out: list[str] = []
    seen: set[str] = set()
    for v in values:
        s = str(v).strip()
        if not s.isdigit():
            continue
        padded = s.zfill(width)
        if len(padded) == width and padded not in seen:
            seen.add(padded)
            out.append(padded)
    return out


def load_all_manual_tips(manual_dir: Path) -> list[dict]:
    """Load all valid manual YAML tip files from `sources/manual/`."""
    if not manual_dir.exists():
        return []
    docs: list[dict] = []
    for path in sorted(manual_dir.glob("*.yaml")) + sorted(manual_dir.glob("*.yml")):
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
        if not isinstance(raw, dict) or not raw.get("draw_date"):
            continue
        draw_date = str(raw["draw_date"]).strip()
        captured_at = str(raw.get("captured_at") or "").strip()
        note = str(raw.get("note") or "").strip() or None
        normalized_sources: list[dict] = []
        for src in raw.get("sources") or []:
            if not isinstance(src, dict) or not src.get("id"):
                continue
            raw_nums = src.get("numbers") or {}
            numbers = {
                prize: _normalize_nums(raw_nums.get(prize), width)
                for prize, width in PRIZE_WIDTHS.items()
            }
            normalized_sources.append(
                {
                    "id": str(src["id"]).strip(),
                    "name": str(src.get("name") or src["id"]).strip(),
                    "url": str(src.get("url") or "").strip(),
                    "note": str(src.get("note") or "").strip() or None,
                    "is_demo": bool(src.get("is_demo", False)),
                    "extraction_method": str(src.get("extraction_method") or "manual"),
                    "published_at": src.get("published_at"),
                    "numbers": numbers,
                }
            )
        docs.append(
            {
                "draw_date": draw_date,
                "captured_at": captured_at,
                "note": note,
                "sources": normalized_sources,
            }
        )
    return docs


def compute_sources_leaderboard(
    tips_docs: list[dict], draws_by_date: dict[str, DrawRecord]
) -> list[dict]:
    """Calculate historical hit-rate per guru source against finalized draws."""
    stats: dict[str, dict] = {}
    for doc in tips_docs:
        draw_date = doc["draw_date"]
        draw = draws_by_date.get(draw_date)
        is_final = draw is not None and draw.status == "final"

        for src in doc["sources"]:
            sid = src["id"]
            if sid not in stats:
                stats[sid] = {
                    "id": sid,
                    "name": src["name"],
                    "url": src["url"],
                    "is_demo": src.get("is_demo", False),
                    "extraction_method": src.get("extraction_method", "manual"),
                    "published_at": src.get("published_at"),
                    "draws_tracked": 0,
                    "draws_evaluated": 0,
                    "hits_last2": 0,
                    "picks_last2": 0,
                    "hits_last3": 0,
                    "picks_last3": 0,
                    "hits_front3": 0,
                    "picks_front3": 0,
                    "latest_draw": draw_date,
                    "weight": 1.0,
                }
            entry = stats[sid]
            entry["draws_tracked"] += 1
            if draw_date >= entry["latest_draw"]:
                entry["latest_draw"] = draw_date
                entry["name"] = src["name"]
                entry["url"] = src["url"]
                entry["is_demo"] = src.get("is_demo", False)
                entry["extraction_method"] = src.get("extraction_method", "manual")
                entry["published_at"] = src.get("published_at")

            if is_final and draw is not None:
                entry["draws_evaluated"] += 1
                nums = src["numbers"]
                l2 = nums.get("last2") or []
                l3 = nums.get("last3") or []
                f3 = nums.get("front3") or []
                entry["picks_last2"] += len(l2)
                entry["picks_last3"] += len(l3)
                entry["picks_front3"] += len(f3)
                if draw.last2 in l2:
                    entry["hits_last2"] += 1
                if any(n in draw.last3 for n in l3):
                    entry["hits_last3"] += 1
                if any(n in draw.front3 for n in f3):
                    entry["hits_front3"] += 1

    leaderboard: list[dict] = []
    for entry in stats.values():
        ev = entry["draws_evaluated"]
        hit_rate_last2 = (entry["hits_last2"] / ev) if ev > 0 else None
        # Smooth source reliability weight (default 1.0 for new sources)
        if ev >= 5 and hit_rate_last2 is not None:
            weight = round(0.7 + min(0.8, hit_rate_last2 * 3.0), 3)
        else:
            weight = 1.0
        entry["hit_rate_last2"] = round(hit_rate_last2, 4) if hit_rate_last2 is not None else None
        entry["weight"] = weight
        leaderboard.append(entry)

    leaderboard.sort(
        key=lambda x: (
            -(x["hit_rate_last2"] if x["hit_rate_last2"] is not None else -1),
            -x["draws_tracked"],
            x["id"],
        )
    )
    return leaderboard


def get_tips_for_draw(tips_docs: list[dict], draw_date: str) -> dict | None:
    for doc in tips_docs:
        if doc["draw_date"] == draw_date:
            return doc
    return None


def merge_tips_docs(manual_docs: list[dict], auto_doc: dict | None) -> list[dict]:
    """Merge auto-extracted RSS tips into manual tip docs for the same draw_date.

    If real (non-demo) sources exist for a draw, demo placeholder entries are omitted.
    """
    if not auto_doc or not auto_doc.get("sources"):
        return manual_docs

    draw_date = auto_doc["draw_date"]
    by_date: dict[str, dict] = {d["draw_date"]: d for d in manual_docs}
    existing = by_date.get(draw_date)

    combined_sources: dict[str, dict] = {}
    if existing:
        for s in existing.get("sources") or []:
            combined_sources[s["id"]] = s
    for s in auto_doc.get("sources") or []:
        combined_sources[s["id"]] = s

    sources_list = list(combined_sources.values())
    has_real = any(not s.get("is_demo", False) for s in sources_list)
    if has_real:
        sources_list = [s for s in sources_list if not s.get("is_demo", False)]

    by_date[draw_date] = {
        "draw_date": draw_date,
        "captured_at": auto_doc.get("captured_at") or (existing or {}).get("captured_at") or "",
        "note": auto_doc.get("note") or (existing or {}).get("note"),
        "sources": sources_list,
    }
    return sorted(by_date.values(), key=lambda x: x["draw_date"])
