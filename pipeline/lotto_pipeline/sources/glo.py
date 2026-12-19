"""Official Thai Government Lottery Office (GLO) API client."""

from __future__ import annotations

import httpx

from lotto_pipeline.models import DrawRecord, FullDrawRecord

GLO_LATEST_URL = "https://www.glo.or.th/api/lottery/getLatestLottery"
GLO_BY_DATE_URL = "https://www.glo.or.th/api/checking/getLotteryResult"
DEFAULT_TIMEOUT = 15.0


def _extract_values(prize_obj: dict | None, length: int) -> list[str]:
    if not prize_obj:
        return []
    items = prize_obj.get("number") or []
    result: list[str] = []
    for item in items:
        raw = str(item.get("value", "")).strip()
        if raw and raw.isdigit():
            result.append(raw.zfill(length))
    return sorted(result)


def parse_glo_response(payload: dict, expected_date: str | None = None) -> DrawRecord | None:
    """Parse a GLO API JSON payload into a DrawRecord."""
    if not payload or not payload.get("status"):
        return None
    resp = payload.get("response") or {}
    # getLotteryResult wraps the draw payload inside response.result,
    # whereas getLatestLottery places date/data directly under response.
    if isinstance(resp.get("result"), dict):
        resp = resp["result"]
    draw_date = str(resp.get("date") or "").strip()
    if not draw_date and expected_date:
        draw_date = expected_date
    if not draw_date or len(draw_date) != 10:
        return None

    data = resp.get("data") or {}
    first_list = _extract_values(data.get("first"), 6)
    first = first_list[0] if first_list else ""
    front3 = _extract_values(data.get("last3f"), 3)
    last3 = _extract_values(data.get("last3b"), 3)
    last2_list = _extract_values(data.get("last2"), 2)
    last2 = last2_list[0] if last2_list else ""

    if not first and not last2 and not last3 and not front3:
        return None

    # Pre-2015-09-01 draws had no front3 prize
    has_full_front3 = draw_date < "2015-09-01" or len(front3) >= 2
    is_complete = bool(first) and bool(last2) and len(last3) >= 2 and has_full_front3
    status = "final" if is_complete else "partial"

    return DrawRecord(
        draw_date=draw_date,
        status=status,
        first=first,
        front3=front3,
        last3=last3,
        last2=last2,
        sources=["glo"],
    )


def fetch_latest_glo(client: httpx.Client | None = None) -> DrawRecord | None:
    """Fetch the latest lottery draw from the official GLO API."""
    owns_client = client is None
    if owns_client:
        client = httpx.Client(timeout=DEFAULT_TIMEOUT)
    try:
        resp = client.post(GLO_LATEST_URL, json={}, headers={"Content-Type": "application/json"})
        resp.raise_for_status()
        return parse_glo_response(resp.json())
    except httpx.HTTPError:
        return None
    finally:
        if owns_client and client is not None:
            client.close()


def parse_glo_full_response(
    payload: dict, expected_date: str | None = None
) -> FullDrawRecord | None:
    """Parse a GLO API JSON payload into a FullDrawRecord (all 168 6-digit prizes)."""
    if not payload or not payload.get("status"):
        return None
    resp = payload.get("response") or {}
    if isinstance(resp.get("result"), dict):
        resp = resp["result"]
    draw_date = str(resp.get("date") or "").strip()
    if not draw_date and expected_date:
        draw_date = expected_date
    if not draw_date or len(draw_date) != 10:
        return None

    data = resp.get("data") or {}
    first_list = _extract_values(data.get("first"), 6)
    first = first_list[0] if first_list else ""
    near1 = _extract_values(data.get("near1"), 6)
    second = _extract_values(data.get("second"), 6)
    third = _extract_values(data.get("third"), 6)
    fourth = _extract_values(data.get("fourth"), 6)
    fifth = _extract_values(data.get("fifth"), 6)
    front3 = _extract_values(data.get("last3f"), 3)
    last3 = _extract_values(data.get("last3b"), 3)
    last2_list = _extract_values(data.get("last2"), 2)
    last2 = last2_list[0] if last2_list else ""

    if (
        not first
        or not last2
        or len(second) != 5
        or len(third) != 10
        or len(fourth) != 50
        or len(fifth) != 100
    ):
        return None

    return FullDrawRecord(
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
        sources=["glo"],
    )


def fetch_latest_full_glo(client: httpx.Client | None = None) -> FullDrawRecord | None:
    """Fetch the latest full 168-prize draw from the official GLO API."""
    owns_client = client is None
    if owns_client:
        client = httpx.Client(timeout=DEFAULT_TIMEOUT)
    try:
        resp = client.post(GLO_LATEST_URL, json={}, headers={"Content-Type": "application/json"})
        resp.raise_for_status()
        return parse_glo_full_response(resp.json())
    except httpx.HTTPError:
        return None
    finally:
        if owns_client and client is not None:
            client.close()


def fetch_full_draw_by_date_glo(
    draw_date: str, client: httpx.Client | None = None
) -> FullDrawRecord | None:
    """Fetch a specific full 168-prize draw (YYYY-MM-DD) from the official GLO API."""
    year, month, day = draw_date.split("-")
    owns_client = client is None
    if owns_client:
        client = httpx.Client(timeout=DEFAULT_TIMEOUT)
    try:
        resp = client.post(
            GLO_BY_DATE_URL,
            json={"date": day, "month": month, "year": year},
            headers={"Content-Type": "application/json"},
        )
        resp.raise_for_status()
        return parse_glo_full_response(resp.json(), expected_date=draw_date)
    except httpx.HTTPError:
        return None
    finally:
        if owns_client and client is not None:
            client.close()


def fetch_draw_by_date_glo(draw_date: str, client: httpx.Client | None = None) -> DrawRecord | None:
    """Fetch a specific draw date (YYYY-MM-DD) from the official GLO API."""
    year, month, day = draw_date.split("-")
    owns_client = client is None
    if owns_client:
        client = httpx.Client(timeout=DEFAULT_TIMEOUT)
    try:
        resp = client.post(
            GLO_BY_DATE_URL,
            json={"date": day, "month": month, "year": year},
            headers={"Content-Type": "application/json"},
        )
        resp.raise_for_status()
        return parse_glo_response(resp.json(), expected_date=draw_date)
    except httpx.HTTPError:
        return None
    finally:
        if owns_client and client is not None:
            client.close()
