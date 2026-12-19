"""Thai Government Lottery draw calendar with holiday reschedule rules."""

from __future__ import annotations

from datetime import date

from lotto_pipeline.models import CalendarDraw, YearCalendar

# Known specific overrides where GLO announced a rescheduled date.
# Maps nominal (year, month, day) -> (actual_date_iso, reason).
NOMINAL_OVERRIDES: dict[tuple[int, int, int], tuple[str, str]] = {
    # New Year's Day shifts (verified historical; future dates verified dynamically via Gemini Search)
    (2025, 1, 1): ("2025-01-02", "เลื่อนจากวันขึ้นปีใหม่ 1 ม.ค."),
    (2026, 1, 1): ("2026-01-02", "เลื่อนจากวันขึ้นปีใหม่ 1 ม.ค."),
    # 2024 Special shift examples
    (2024, 1, 1): ("2023-12-30", "เลื่อนจากวันขึ้นปีใหม่ 1 ม.ค. 2567"),
    # Special historical COVID/holiday overrides
    (2020, 4, 1): ("2020-05-16", "เลื่อนจากสถานการณ์โควิด-19"),
}


def _resolve_nominal(year: int, month: int, day: int) -> CalendarDraw | None:
    """Resolve a nominal (1st or 16th) draw date to its actual draw date."""
    override = NOMINAL_OVERRIDES.get((year, month, day))
    if override is not None:
        actual_iso, reason = override
        if not reason:
            return CalendarDraw(draw_date=actual_iso, is_rescheduled=False)
        return CalendarDraw(draw_date=actual_iso, is_rescheduled=True, reason=reason)

    # Recurring annual Thai holiday rules
    if month == 1 and day == 1:
        return CalendarDraw(
            draw_date=date(year, 1, 2).isoformat(),
            is_rescheduled=True,
            reason="เลื่อนจากวันขึ้นปีใหม่ 1 ม.ค.",
        )
    if month == 1 and day == 16:
        return CalendarDraw(
            draw_date=date(year, 1, 17).isoformat(),
            is_rescheduled=True,
            reason="เลื่อนจากวันครู 16 ม.ค.",
        )
    if month == 5 and day == 1:
        return CalendarDraw(
            draw_date=date(year, 5, 2).isoformat(),
            is_rescheduled=True,
            reason="เลื่อนจากวันแรงงานแห่งชาติ 1 พ.ค.",
        )

    return CalendarDraw(draw_date=date(year, month, day).isoformat(), is_rescheduled=False)


def get_draws_for_year(year: int) -> YearCalendar:
    """Return sorted actual draw dates occurring in the given Gregorian calendar year."""
    by_date: dict[str, CalendarDraw] = {}
    # Check nominal draws from Dec of year-1 (e.g. Jan 1 of year might move to Dec 30 of year-1)
    # as well as Jan 1 of year+1 (which can move into Dec 30 of year).
    candidates: list[tuple[int, int, int]] = []
    for m in range(1, 13):
        candidates.append((year, m, 1))
        candidates.append((year, m, 16))
    candidates.append((year + 1, 1, 1))

    for y, m, d in candidates:
        resolved = _resolve_nominal(y, m, d)
        if resolved is None:
            continue
        if resolved.draw_date.startswith(f"{year:04d}-"):
            by_date[resolved.draw_date] = resolved

    draws = sorted(by_date.values(), key=lambda x: x.draw_date)
    return YearCalendar(year=year, draws=draws)


def reconcile_calendar_with_draws(
    cal: YearCalendar,
    actual_draws: list,
    next_draw: CalendarDraw | None = None,
) -> YearCalendar:
    """Reconcile nominal calendar slots with actual finalized GLO draw dates and verified next draw."""
    year_prefix = f"{cal.year:04d}-"

    def _slot(iso_date: str) -> tuple[int, int]:
        month = int(iso_date[5:7])
        day = int(iso_date[8:10])
        return (month, 0 if day <= 10 else 1)

    by_slot: dict[tuple[int, int], CalendarDraw] = {_slot(d.draw_date): d for d in cal.draws}

    for rec in actual_draws:
        d_date = rec.draw_date
        if not d_date.startswith(year_prefix) or rec.status != "final":
            continue
        day = int(d_date[8:10])
        slot = _slot(d_date)
        existing = by_slot.get(slot)
        if day in (1, 16):
            by_slot[slot] = CalendarDraw(draw_date=d_date, is_rescheduled=False)
        else:
            reason = (
                existing.reason
                if existing and existing.draw_date == d_date and existing.reason
                else "เลื่อนวันออกรางวัลตามประกาศกองสลาก"
            )
            by_slot[slot] = CalendarDraw(
                draw_date=d_date,
                is_rescheduled=True,
                reason=reason,
            )

    if next_draw is not None and next_draw.draw_date.startswith(year_prefix):
        slot = _slot(next_draw.draw_date)
        by_slot[slot] = next_draw

    reconciled = sorted(by_slot.values(), key=lambda x: x.draw_date)
    return YearCalendar(year=cal.year, draws=reconciled)


def get_next_draw(today: date) -> CalendarDraw:
    """Return the first draw date strictly after `today` (or on `today`)."""
    today_iso = today.isoformat()
    for y in (today.year, today.year + 1):
        cal = get_draws_for_year(y)
        for d in cal.draws:
            if d.draw_date >= today_iso:
                return d
    raise RuntimeError(f"Could not determine next draw date from {today_iso}")


def get_missing_draws(last_final_draw: str | None, today: date) -> list[CalendarDraw]:
    """Return draw dates strictly after `last_final_draw` up to and including `today`."""
    today_iso = today.isoformat()
    if last_final_draw:
        start_year = int(last_final_draw[:4])
    else:
        start_year = today.year

    missing: list[CalendarDraw] = []
    for y in range(start_year, today.year + 1):
        cal = get_draws_for_year(y)
        for d in cal.draws:
            if d.draw_date > today_iso:
                continue
            if last_final_draw is None or d.draw_date > last_final_draw:
                missing.append(d)
    return missing
