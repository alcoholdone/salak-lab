from pathlib import Path

from lotto_pipeline.models import DrawRecord
from lotto_pipeline.sources.glo import parse_glo_full_response, parse_glo_response
from lotto_pipeline.storage import load_all_draws, merge_draw, upsert_draws


def _make_draw(date_str: str, first="123456", last2="78", status="final", sources=None, front3=None):
    return DrawRecord(
        draw_date=date_str,
        status=status,
        first=first,
        front3=front3 if front3 is not None else (["111", "222"] if date_str >= "2015-09-01" else []),
        last3=["333", "444"],
        last2=last2,
        sources=sources or ["glo"],
    )


def test_pre_2015_empty_front3_valid():
    rec = _make_draw("2014-06-01", front3=[])
    assert rec.front3 == []
    assert rec.status == "final"


def test_partial_to_final_upgrade():
    partial = _make_draw("2026-12-16", first="", last2="", status="partial", sources=["glo"])
    final = _make_draw("2026-12-16", status="final", sources=["glo"])
    merged = merge_draw(partial, final)
    assert merged.status == "final"
    assert merged.first == "123456"


def test_conflict_marks_unverified():
    a = _make_draw("2026-12-16", last2="01", sources=["glo"])
    b = _make_draw("2026-12-16", last2="99", sources=["rayriffy"])
    merged = merge_draw(a, b)
    assert merged.status == "unverified"
    assert set(merged.sources) == {"glo", "rayriffy"}


def test_idempotent_upsert(tmp_path: Path):
    d1 = _make_draw("2026-12-01", last2="11")
    d2 = _make_draw("2026-12-16", last2="22")
    upsert_draws(tmp_path, [d1, d2])
    upsert_draws(tmp_path, [d1, d2])  # run twice
    loaded = load_all_draws(tmp_path)
    assert len(loaded) == 2
    assert [d.draw_date for d in loaded] == ["2026-12-01", "2026-12-16"]


def test_parse_glo_both_shapes():
    data_block = {
        "first": {"number": [{"value": "605203"}]},
        "last3f": {"number": [{"value": "062"}, {"value": "766"}]},
        "last3b": {"number": [{"value": "703"}, {"value": "747"}]},
        "last2": {"number": [{"value": "01"}]},
    }
    latest_payload = {"status": True, "response": {"date": "2026-12-17", "data": data_block}}
    hist_payload = {
        "status": True,
        "response": {"result": {"date": "2025-01-02", "data": data_block}},
    }
    r1 = parse_glo_response(latest_payload)
    r2 = parse_glo_response(hist_payload)
    assert r1 is not None and r1.draw_date == "2026-12-17" and r1.status == "final"
    assert r2 is not None and r2.draw_date == "2025-01-02" and r2.status == "final"


def test_parse_glo_full_response():
    full_data = {
        "first": {"number": [{"value": "605203"}]},
        "near1": {"number": [{"value": "605202"}, {"value": "605204"}]},
        "second": {"number": [{"value": str(100000 + i)} for i in range(5)]},
        "third": {"number": [{"value": str(200000 + i)} for i in range(10)]},
        "fourth": {"number": [{"value": str(300000 + i)} for i in range(50)]},
        "fifth": {"number": [{"value": str(400000 + i)} for i in range(100)]},
        "last3f": {"number": [{"value": "062"}, {"value": "766"}]},
        "last3b": {"number": [{"value": "703"}, {"value": "747"}]},
        "last2": {"number": [{"value": "01"}]},
    }
    payload = {
        "status": True,
        "response": {"result": {"date": "2026-12-17", "data": full_data}},
    }
    rec = parse_glo_full_response(payload)
    assert rec is not None
    assert rec.draw_date == "2026-12-17"
    assert len(rec.all_six_digit_winners()) == 168
