"""Fallback client for rayriffy/thai-lotto-api."""

from __future__ import annotations

import httpx

from lotto_pipeline.models import DrawRecord

RAYRIFFY_BASE_URL = "https://lotto.api.rayriffy.com"
DEFAULT_TIMEOUT = 12.0


def _iso_to_ddmmyyyy_be(draw_date: str) -> str:
    year, month, day = draw_date.split("-")
    year_be = int(year) + 543
    return f"{day}{month}{year_be}"


def parse_rayriffy_response(payload: dict, expected_date: str) -> DrawRecord | None:
    """Parse rayriffy thai-lotto-api JSON into a DrawRecord."""
    if not payload or payload.get("status") != "success":
        return None
    resp = payload.get("response") or {}
    prizes = resp.get("prizes") or []
    running = resp.get("runningNumbers") or []

    first = ""
    for p in prizes:
        if p.get("id") == "prizeFirst" and p.get("number"):
            first = str(p["number"][0]).strip().zfill(6)

    front3: list[str] = []
    last3: list[str] = []
    last2 = ""
    for r in running:
        rid = r.get("id")
        nums = [str(n).strip() for n in (r.get("number") or []) if str(n).strip().isdigit()]
        if rid == "runningNumberFrontThree":
            front3 = sorted(n.zfill(3) for n in nums)
        elif rid == "runningNumberBackThree":
            last3 = sorted(n.zfill(3) for n in nums)
        elif rid == "runningNumberBackTwo" and nums:
            last2 = nums[0].zfill(2)

    if not first and not last2 and not last3 and not front3:
        return None

    has_full_front3 = expected_date < "2015-09-01" or len(front3) >= 2
    is_complete = bool(first) and bool(last2) and len(last3) >= 2 and has_full_front3
    status = "final" if is_complete else "partial"

    return DrawRecord(
        draw_date=expected_date,
        status=status,
        first=first,
        front3=front3,
        last3=last3,
        last2=last2,
        sources=["rayriffy"],
    )


def fetch_draw_by_date_rayriffy(
    draw_date: str, client: httpx.Client | None = None
) -> DrawRecord | None:
    """Fetch a specific draw date from rayriffy API (returns None on failure)."""
    code = _iso_to_ddmmyyyy_be(draw_date)
    owns_client = client is None
    if owns_client:
        client = httpx.Client(timeout=DEFAULT_TIMEOUT)
    try:
        resp = client.get(f"{RAYRIFFY_BASE_URL}/lotto/{code}")
        resp.raise_for_status()
        return parse_rayriffy_response(resp.json(), expected_date=draw_date)
    except httpx.HTTPError:
        return None
    finally:
        if owns_client and client is not None:
            client.close()
