from datetime import date

from lotto_pipeline.calendar import (
    get_draws_for_year,
    get_missing_draws,
    get_next_draw,
    reconcile_calendar_with_draws,
)
from lotto_pipeline.models import DrawRecord


def test_rescheduled_holidays_2026():
    cal = get_draws_for_year(2026)
    dates = {d.draw_date: d for d in cal.draws}
    assert "2026-01-02" in dates
    assert dates["2026-01-02"].is_rescheduled is True
    assert "2026-01-17" in dates
    assert dates["2026-01-17"].is_rescheduled is True
    assert "2026-05-02" in dates
    assert dates["2026-05-02"].is_rescheduled is True
    assert "2026-06-01" in dates
    assert dates["2026-06-01"].is_rescheduled is False


def test_next_draw_calculation():
    nxt = get_next_draw(date(2026, 12, 19))
    assert nxt.draw_date == "2027-01-02"
    assert nxt.is_rescheduled is True


def test_missing_draws():
    missing = get_missing_draws("2026-11-16", date(2026, 12, 19))
    dates = [d.draw_date for d in missing]
    assert dates == ["2026-12-01", "2026-12-16"]


def test_reconcile_calendar_with_actual_draws():
    cal = get_draws_for_year(2026)
    actual = [
        DrawRecord(
            draw_date="2026-12-17",
            status="final",
            first="605203",
            front3=["062", "766"],
            last3=["703", "747"],
            last2="01",
            sources=["glo"],
        )
    ]
    reconciled = reconcile_calendar_with_draws(cal, actual)
    by_date = {d.draw_date: d for d in reconciled.draws}
    assert "2026-12-16" not in by_date
    assert "2026-12-17" in by_date
    assert by_date["2026-12-17"].is_rescheduled is True
    assert by_date["2026-12-17"].reason is not None
