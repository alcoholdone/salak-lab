"""CLI entrypoint for the My-Lotto data pipeline."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import date, datetime, timezone
from pathlib import Path

from lotto_pipeline.analysis.backtest import (
    run_detailed_last2_backtest,
    run_walk_forward_backtest,
)
from lotto_pipeline.analysis.scoring import build_prediction
from lotto_pipeline.analysis.signals import build_all6_positional_stats, build_last2_matrix
from lotto_pipeline.calendar import (
    get_draws_for_year,
    get_next_draw,
    reconcile_calendar_with_draws,
)
from lotto_pipeline.models import CalendarDraw, DataIndex
from lotto_pipeline.sources.llm_extract import (
    extract_tips_from_articles,
    fetch_tips_with_gemini_search,
    match_known_guru,
    verify_next_draw_with_gemini,
)
from lotto_pipeline.sources.manual_tips import (
    compute_sources_leaderboard,
    get_tips_for_draw,
    load_all_manual_tips,
    merge_tips_docs,
)
from lotto_pipeline.sources.news_rss import (
    fetch_thai_lottery_news_rss,
    filter_articles_for_upcoming_draw,
)
from lotto_pipeline.sources.seed import (
    backfill_full_draws_from_glo,
    fetch_heart_archive,
    fetch_heart_archive_full,
    fetch_recent_from_glo,
)
from lotto_pipeline.storage import (
    load_all_draws,
    load_all_full_draws,
    upsert_draws,
    upsert_full_draws,
    validate_with_schema,
    write_json_atomic,
    write_json_if_changed,
)


def _find_repo_root() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "schemas").exists():
            return parent
    return Path.cwd()


def cmd_seed(root: Path, today: date) -> int:
    data_dir = root / "data"
    print("Downloading historical archive (heart/Data-Set-Thai-Lotto)...")
    archive_draws = fetch_heart_archive()
    print(f"Parsed {len(archive_draws)} draws from archive.")
    if not archive_draws:
        print("ERROR: Archive returned 0 draws.", file=sys.stderr)
        return 1

    last_archive_date = archive_draws[-1].draw_date
    print(f"Archive latest: {last_archive_date}. Backfilling newer draws from GLO API...")
    recent_draws = fetch_recent_from_glo(last_archive_date, today)
    print(f"Fetched {len(recent_draws)} newer draws from GLO API.")

    all_draws = upsert_draws(data_dir, [*archive_draws, *recent_draws])
    print(f"Stored {len(all_draws)} total draws ({all_draws[0].draw_date} .. {all_draws[-1].draw_date}).")

    _sync_full_draws(data_dir, all_draws, include_archive_csv=True, min_year=2010)
    return 0


def _sync_full_draws(
    data_dir: Path,
    all_draws: list,
    include_archive_csv: bool = False,
    min_year: int = 2015,
) -> None:
    """Incrementally populate `data/draws_full/{YYYY}.json` with all 168 6-digit prizes."""
    existing_full = {d.draw_date for d in load_all_full_draws(data_dir)}
    if include_archive_csv:
        try:
            csv_full = fetch_heart_archive_full()
            if csv_full:
                stored = upsert_full_draws(data_dir, csv_full)
                existing_full = {d.draw_date for d in stored}
                print(f"Seeded {len(csv_full)} full 168-prize draws from heart CSV.")
        except Exception as exc:
            print(f"WARN: Could not seed full CSV archive: {exc}")

    missing_dates = [
        d.draw_date
        for d in all_draws
        if d.status == "final"
        and int(d.draw_date[:4]) >= min_year
        and d.draw_date not in existing_full
    ]
    if not missing_dates:
        print(f"Full 168-prize draws up to date ({len(existing_full)} total).")
        return

    print(f"Backfilling {len(missing_dates)} missing full 168-prize draw(s) from GLO API...")
    fetched = backfill_full_draws_from_glo(missing_dates, max_workers=8)
    print(f"Fetched {len(fetched)}/{len(missing_dates)} full draws from GLO API.")
    if fetched:
        stored = upsert_full_draws(data_dir, fetched)
        print(f"Stored {len(stored)} total full 168-prize draws.")


def cmd_update(root: Path, today: date) -> int:
    data_dir = root / "data"
    existing = load_all_draws(data_dir)
    if not existing:
        return cmd_seed(root, today)

    finals = [d for d in existing if d.status == "final"]
    last_final = finals[-1].draw_date if finals else None
    print(f"Last final draw in repo: {last_final}. Checking GLO API up to {today.isoformat()}...")
    recent = fetch_recent_from_glo(last_final, today)
    if recent:
        print(f"Upserting {len(recent)} draw(s): {[d.draw_date for d in recent]}")
        all_draws = upsert_draws(data_dir, recent)
    else:
        print("No new draws found.")
        all_draws = existing

    _sync_full_draws(data_dir, all_draws, include_archive_csv=False, min_year=2015)
    finals_after = [d for d in all_draws if d.status == "final"]
    _refresh_next_draw_online(data_dir, finals_after[-1].draw_date if finals_after else None, today)
    return 0


def _resolve_next_draw(
    data_dir: Path, last_final_draw: str | None, today: date
) -> CalendarDraw:
    """Resolve next draw date: prefer verified `data/calendar/next_draw.json` if still valid."""
    override_path = data_dir / "calendar" / "next_draw.json"
    if override_path.exists():
        try:
            raw = json.loads(override_path.read_text(encoding="utf-8"))
            cal = CalendarDraw.model_validate(raw)
            today_iso = today.isoformat()
            if cal.draw_date >= today_iso and (
                not last_final_draw or cal.draw_date > last_final_draw
            ):
                return cal
        except Exception:
            pass

    next_cal = get_next_draw(today)
    if last_final_draw and next_cal.draw_date <= last_final_draw:
        from datetime import timedelta

        next_cal = get_next_draw(today + timedelta(days=1))
    return next_cal


def _refresh_next_draw_online(
    data_dir: Path, last_final_draw: str | None, today: date
) -> CalendarDraw:
    """Verify next draw date dynamically with Gemini Search Grounding and persist it."""
    verified = verify_next_draw_with_gemini(last_final_draw, today)
    if verified is not None:
        write_json_atomic(
            data_dir / "calendar" / "next_draw.json",
            verified.model_dump(exclude_none=True),
        )
        print(
            f"Verified next draw date via Gemini Search: {verified.draw_date} "
            f"(rescheduled={verified.is_rescheduled}, reason={verified.reason})"
        )
        return verified
    return _resolve_next_draw(data_dir, last_final_draw, today)


def cmd_analyze(root: Path, today: date) -> int:
    data_dir = root / "data"
    schemas_dir = root / "schemas"
    manual_dir = root / "sources" / "manual"

    draws = load_all_draws(data_dir)
    if not draws:
        print("ERROR: No draws found in data/draws/. Run seed first.", file=sys.stderr)
        return 1

    # Validate draws against schema
    for d in draws:
        validate_with_schema(d.to_schema_dict(), schemas_dir / "draw.schema.json")

    finals = [d for d in draws if d.status == "final"]
    full_draws = load_all_full_draws(data_dir)
    for fd in full_draws:
        validate_with_schema(fd.to_schema_dict(), schemas_dir / "draw_full.schema.json")
    draws_by_date = {d.draw_date: d for d in draws}
    last_final_draw = finals[-1].draw_date if finals else None

    # Determine next draw date (preferring dynamically verified next_draw.json)
    next_cal = _resolve_next_draw(data_dir, last_final_draw, today)
    next_draw_date = next_cal.draw_date

    # Save calendars for current and next year (reconciled with actual GLO draw dates)
    for y in sorted({today.year, int(next_draw_date[:4])}):
        cal = reconcile_calendar_with_draws(get_draws_for_year(y), finals, next_draw=next_cal)
        cal_dict = cal.to_schema_dict()
        validate_with_schema(cal_dict, schemas_dir / "calendar.schema.json")
        write_json_if_changed(data_dir / "calendar" / f"{y}.json", cal_dict)

    # Load manual tips + preserve any previously fetched RSS tips
    manual_docs = load_all_manual_tips(manual_dir)
    existing_auto_path = data_dir / "tips" / f"{next_draw_date}.json"
    existing_auto_doc: dict | None = None
    if existing_auto_path.exists():
        raw_existing = json.loads(existing_auto_path.read_text(encoding="utf-8"))
        auto_sources = [
            s for s in (raw_existing.get("sources") or []) if not s.get("is_demo", False) and str(s.get("id", "")).startswith("rss-")
        ]
        if auto_sources:
            existing_auto_doc = {
                "draw_date": next_draw_date,
                "captured_at": raw_existing.get("captured_at", ""),
                "note": raw_existing.get("note"),
                "sources": auto_sources,
            }

    tips_docs = merge_tips_docs(manual_docs, existing_auto_doc)
    leaderboard = compute_sources_leaderboard(tips_docs, draws_by_date)
    source_weights = {entry["id"]: float(entry["weight"]) for entry in leaderboard}
    write_json_if_changed(data_dir / "sources.json", {"sources": leaderboard})

    for doc in tips_docs:
        write_json_if_changed(data_dir / "tips" / f"{doc['draw_date']}.json", doc)

    tips_for_next = get_tips_for_draw(tips_docs, next_draw_date)

    # Strict walk-forward backtest (+ per-signal & yearly breakdown)
    print("Running walk-forward backtest...")
    backtest = run_walk_forward_backtest(finals, full_draws=full_draws)
    write_json_if_changed(data_dir / "backtest" / "summary.json", backtest.model_dump())
    detailed_bt = run_detailed_last2_backtest(finals)
    write_json_if_changed(data_dir / "backtest" / "detailed.json", detailed_bt)

    # Prediction for next draw
    print(f"Generating prediction for next draw {next_draw_date}...")
    prediction = build_prediction(
        history=finals,
        draw_date=next_draw_date,
        backtest=backtest,
        tips_for_draw=tips_for_next,
        source_weights=source_weights,
        full_history=full_draws,
    )
    pred_dict = prediction.model_dump()
    validate_with_schema(pred_dict, schemas_dir / "prediction.schema.json")
    write_json_if_changed(data_dir / "predictions" / f"{next_draw_date}.json", pred_dict)

    # 10x10 heatmap matrix for last2 & positional stats for all 168 6-digit prizes
    target_month = int(next_draw_date[5:7])
    matrix = build_last2_matrix(finals, target_month=target_month)
    write_json_if_changed(data_dir / "stats" / "last2_matrix.json", matrix)
    all6_stats = build_all6_positional_stats(full_draws)
    write_json_if_changed(data_dir / "stats" / "all6_positional.json", all6_stats)

    # Latest draw & index
    generated_at = datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")
    latest_draw = draws[-1]
    latest_payload = {
        "generated_at": generated_at,
        "draw": latest_draw.to_schema_dict(),
        "next_draw": {
            "draw_date": next_draw_date,
            "is_rescheduled": next_cal.is_rescheduled,
            "reason": next_cal.reason,
        },
        "total_draws": len(draws),
    }
    write_json_if_changed(data_dir / "latest.json", latest_payload)

    available_years = sorted({int(d.draw_date[:4]) for d in draws})
    index_obj = DataIndex(
        generated_at=generated_at,
        last_final_draw=last_final_draw,
        next_draw=next_draw_date,
        next_draw_rescheduled_reason=next_cal.reason,
        available_years=available_years,
        total_draws=len(draws),
        latest_prediction_date=next_draw_date,
    )
    index_dict = index_obj.model_dump()
    validate_with_schema(index_dict, schemas_dir / "index.schema.json")
    write_json_if_changed(data_dir / "index.json", index_dict)

    print(
        f"Done! total_draws={len(draws)} full_draws={len(full_draws)} "
        f"years={available_years[0]}..{available_years[-1]} "
        f"last_final={last_final_draw} next={next_draw_date} "
        f"bt_last2={backtest.last2.hits_top5}/{backtest.last2.draws_evaluated} "
        f"bt_tier1to5={backtest.tier1to5.hits_top5}/{backtest.tier1to5.draws_evaluated}"
    )
    return 0


def cmd_fetch_tips(root: Path, today: date) -> int:
    data_dir = root / "data"
    draws = load_all_draws(data_dir)
    finals = [d for d in draws if d.status == "final"]
    last_final_draw = finals[-1].draw_date if finals else None

    next_cal = _refresh_next_draw_online(data_dir, last_final_draw, today)
    next_draw_date = next_cal.draw_date

    print(f"Fetching direct Thai lottery RSS feeds for upcoming draw {next_draw_date}...")
    raw_articles = fetch_thai_lottery_news_rss()
    articles = filter_articles_for_upcoming_draw(raw_articles, last_final_draw, next_draw_date)
    print(
        f"Fetched {len(raw_articles)} recent tip article(s); "
        f"{len(articles)} match upcoming draw {next_draw_date} "
        f"(filtered out {len(raw_articles) - len(articles)} past-draw item(s))."
    )
    extracted = extract_tips_from_articles(articles, next_draw_date)
    methods = sorted({s.get("extraction_method", "rss-regex") for s in extracted})
    print(f"Extracted tips from {len(extracted)} source(s) using {methods}.")

    captured_at = datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")
    manual_docs = load_all_manual_tips(root / "sources" / "manual")
    manual_for_next = get_tips_for_draw(manual_docs, next_draw_date)

    # Accumulate: load existing non-demo sources for this draw so rotated RSS items are never wiped
    tips_path = data_dir / "tips" / f"{next_draw_date}.json"
    existing_sources: dict[str, dict] = {}
    if tips_path.exists():
        try:
            raw_prev = json.loads(tips_path.read_text(encoding="utf-8"))
            for s in raw_prev.get("sources") or []:
                if s.get("is_demo", False) or not s.get("id"):
                    continue
                # Keep manual entries or RSS entries matching curated major gurus only
                if s.get("extraction_method") == "manual" or match_known_guru(
                    str(s.get("name") or ""), str(s.get("note") or "")
                ):
                    existing_sources[str(s["id"])] = s
        except (ValueError, OSError):
            pass

    for s in extracted:
        existing_sources[str(s["id"])] = s

    accumulated = sorted(
        existing_sources.values(),
        key=lambda x: (x.get("published_at") or "", x.get("id") or ""),
        reverse=True,
    )

    if accumulated:
        pub_names = "/".join(
            sorted({str(a.get("publisher") or "RSS") for a in articles})
        ) or "RSS"
        note_text = (
            f"สะสมอัตโนมัติสำหรับงวด {next_draw_date} ({len(accumulated)} แหล่ง"
            + (f" · ล่าสุดจาก {pub_names}" if articles else "")
            + ")"
        )
        auto_doc = {
            "draw_date": next_draw_date,
            "captured_at": captured_at,
            "note": note_text,
            "sources": accumulated,
        }
        merged_docs = merge_tips_docs(manual_docs, auto_doc)
        next_doc = get_tips_for_draw(merged_docs, next_draw_date)
    elif manual_for_next:
        next_doc = manual_for_next
    else:
        next_doc = {
            "draw_date": next_draw_date,
            "captured_at": captured_at,
            "note": "ยังไม่มีข่าวแนวทางสำหรับงวดนี้ (ระบบตรวจเช็กอัตโนมัติทุกวัน 08:00 และ 20:00 น.)",
            "sources": [],
        }

    if next_doc is not None:
        write_json_if_changed(tips_path, next_doc)

    return cmd_analyze(root, today)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="lotto-pipeline")
    parser.add_argument(
        "command",
        choices=["seed", "update", "analyze", "build-all", "fetch-tips"],
        help="Pipeline command to run",
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=None,
        help="Repository root path (auto-detected if omitted)",
    )
    parser.add_argument(
        "--today",
        type=str,
        default=None,
        help="Override today's date (YYYY-MM-DD)",
    )
    args = parser.parse_args(argv)
    root = args.root.resolve() if args.root else _find_repo_root()
    today = date.fromisoformat(args.today) if args.today else date.today()

    if args.command == "seed":
        return cmd_seed(root, today)
    if args.command == "update":
        return cmd_update(root, today)
    if args.command == "analyze":
        return cmd_analyze(root, today)
    if args.command == "build-all":
        rc = cmd_update(root, today)
        if rc != 0:
            return rc
        return cmd_analyze(root, today)
    if args.command == "fetch-tips":
        return cmd_fetch_tips(root, today)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
