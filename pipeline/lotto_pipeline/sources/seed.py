"""Historical Thai lottery dataset seeder (2006–present)."""

from __future__ import annotations

import ast
import csv
import io
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, timedelta

import httpx

from lotto_pipeline.calendar import get_missing_draws
from lotto_pipeline.models import DrawRecord, FullDrawRecord
from lotto_pipeline.sources.glo import (
    fetch_draw_by_date_glo,
    fetch_full_draw_by_date_glo,
    fetch_latest_glo,
)

HEART_CSV_URL = (
    "https://raw.githubusercontent.com/heart/Data-Set-Thai-Lotto/master/lotto.csv"
)
DEFAULT_TIMEOUT = 30.0


def _parse_list_cell(raw: str, width: int) -> list[str]:
    text = (raw or "").strip()
    if not text or text == "[]":
        return []
    try:
        parsed = ast.literal_eval(text)
    except (ValueError, SyntaxError):
        return []
    if not isinstance(parsed, list):
        return []
    out: list[str] = []
    for item in parsed:
        s = str(item).strip()
        if s.isdigit():
            out.append(s.zfill(width))
    return sorted(out)


def parse_heart_csv(csv_text: str) -> list[DrawRecord]:
    """Parse heart/Data-Set-Thai-Lotto lotto.csv into validated DrawRecord list."""
    by_date: dict[str, DrawRecord] = {}
    reader = csv.DictReader(io.StringIO(csv_text))
    for row in reader:
        draw_date = (row.get("date") or "").strip()
        if len(draw_date) != 10:
            continue

        first_raw = (row.get("prize_1st") or "").strip()
        first = first_raw.zfill(6) if first_raw.isdigit() else ""
        front3 = _parse_list_cell(row.get("prize_pre_3digit") or "", 3)
        last3 = _parse_list_cell(row.get("prize_sub_3digits") or "", 3)
        last2_raw = (row.get("prize_2digits") or "").strip()
        last2 = last2_raw.zfill(2) if last2_raw.isdigit() else ""

        if not first or not last2 or not last3:
            continue

        # Pre-2015-09-01 had no front3 prize (4 last3 instead).
        if draw_date < "2015-09-01":
            front3 = []

        by_date[draw_date] = DrawRecord(
            draw_date=draw_date,
            status="final",
            first=first,
            front3=front3,
            last3=last3,
            last2=last2,
            sources=["heart-csv"],
        )
    return sorted(by_date.values(), key=lambda d: d.draw_date)


def fetch_heart_archive(client: httpx.Client | None = None) -> list[DrawRecord]:
    """Download historical CSV from heart/Data-Set-Thai-Lotto."""
    owns_client = client is None
    if owns_client:
        client = httpx.Client(timeout=DEFAULT_TIMEOUT, follow_redirects=True)
    try:
        resp = client.get(HEART_CSV_URL)
        resp.raise_for_status()
        return parse_heart_csv(resp.text)
    finally:
        if owns_client and client is not None:
            client.close()


def fetch_recent_from_glo(
    after_date: str | None, today: date, client: httpx.Client | None = None
) -> list[DrawRecord]:
    """Backfill draws after `after_date` up to `today` using official GLO API."""
    owns_client = client is None
    if owns_client:
        client = httpx.Client(timeout=15.0)
    records: list[DrawRecord] = []
    try:
        # Check calendar dates first
        missing = get_missing_draws(after_date, today)
        checked_dates: set[str] = set()
        for cal_draw in missing:
            rec = fetch_draw_by_date_glo(cal_draw.draw_date, client=client)
            checked_dates.add(cal_draw.draw_date)
            if rec is not None:
                records.append(rec)
                continue
            # If nominal date returned empty, probe +/- 1 day (holiday shifts)
            base_d = date.fromisoformat(cal_draw.draw_date)
            for delta in (-2, -1, 1, 2):
                alt_iso = (base_d + timedelta(days=delta)).isoformat()
                if alt_iso in checked_dates or alt_iso > today.isoformat():
                    continue
                if after_date and alt_iso <= after_date:
                    continue
                checked_dates.add(alt_iso)
                alt_rec = fetch_draw_by_date_glo(alt_iso, client=client)
                if alt_rec is not None:
                    records.append(alt_rec)
                    break

        # Always also check latest draw endpoint (catches unexpected reschedules like Dec 17)
        latest = fetch_latest_glo(client=client)
        if latest is not None and (after_date is None or latest.draw_date > after_date):
            records.append(latest)
    finally:
        if owns_client and client is not None:
            client.close()

    dedup: dict[str, DrawRecord] = {}
    for r in records:
        dedup[r.draw_date] = r
    return sorted(dedup.values(), key=lambda d: d.draw_date)


def parse_heart_csv_full(csv_text: str) -> list[FullDrawRecord]:
    """Parse complete 168-prize rows from heart/Data-Set-Thai-Lotto lotto.csv."""
    by_date: dict[str, FullDrawRecord] = {}
    reader = csv.DictReader(io.StringIO(csv_text))
    for row in reader:
        draw_date = (row.get("date") or "").strip()
        if len(draw_date) != 10:
            continue
        first_raw = (row.get("prize_1st") or "").strip()
        first = first_raw.zfill(6) if first_raw.isdigit() else ""
        last2_raw = (row.get("prize_2digits") or "").strip()
        last2 = last2_raw.zfill(2) if last2_raw.isdigit() else ""
        near1 = _parse_list_cell(row.get("nearby_1st") or "", 6)
        second = _parse_list_cell(row.get("prize_2nd") or "", 6)
        third = _parse_list_cell(row.get("prize_3rd") or "", 6)
        fourth = _parse_list_cell(row.get("prize_4th") or "", 6)
        fifth = _parse_list_cell(row.get("prize_5th") or "", 6)
        front3 = _parse_list_cell(row.get("prize_pre_3digit") or "", 3)
        last3 = _parse_list_cell(row.get("prize_sub_3digits") or "", 3)
        if draw_date < "2015-09-01":
            front3 = []

        if (
            not first
            or not last2
            or len(second) != 5
            or len(third) != 10
            or len(fourth) != 50
            or len(fifth) != 100
        ):
            continue

        by_date[draw_date] = FullDrawRecord(
            draw_date=draw_date,
            first=first,
            near1=near1,
            second=second,
            third=third,
            fourth=fourth,
            fifth=fifth,
            front3=front3,
            last3=last3,
            last2=last2,
            sources=["heart-csv"],
        )
    return sorted(by_date.values(), key=lambda d: d.draw_date)


def fetch_heart_archive_full(client: httpx.Client | None = None) -> list[FullDrawRecord]:
    """Download complete 168-prize records from heart/Data-Set-Thai-Lotto."""
    owns_client = client is None
    if owns_client:
        client = httpx.Client(timeout=DEFAULT_TIMEOUT, follow_redirects=True)
    try:
        resp = client.get(HEART_CSV_URL)
        resp.raise_for_status()
        return parse_heart_csv_full(resp.text)
    finally:
        if owns_client and client is not None:
            client.close()


def backfill_full_draws_from_glo(
    draw_dates: list[str], max_workers: int = 8
) -> list[FullDrawRecord]:
    """Concurrently fetch missing full 168-prize records from GLO API."""
    if not draw_dates:
        return []
    results: list[FullDrawRecord] = []

    def _fetch_one(d_str: str) -> FullDrawRecord | None:
        with httpx.Client(timeout=15.0) as client:
            return fetch_full_draw_by_date_glo(d_str, client=client)

    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        futures = {pool.submit(_fetch_one, d_str): d_str for d_str in draw_dates}
        for fut in as_completed(futures):
            try:
                rec = fut.result()
                if rec is not None:
                    results.append(rec)
            except Exception:
                continue

    return sorted(results, key=lambda d: d.draw_date)
