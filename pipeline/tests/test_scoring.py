from lotto_pipeline.analysis.scoring import build_prediction
from lotto_pipeline.models import BacktestMetric, BacktestSummary, DrawRecord, FullDrawRecord


def _synthetic_full_draws(count: int = 30) -> list[FullDrawRecord]:
    out: list[FullDrawRecord] = []
    year, month = 2024, 1
    for i in range(count):
        day = 1 if i % 2 == 0 else 16
        base = (100000 + i * 7919) % 1000000
        out.append(
            FullDrawRecord(
                draw_date=f"{year:04d}-{month:02d}-{day:02d}",
                first=str(base).zfill(6),
                near1=[str((base - 1) % 1000000).zfill(6), str((base + 1) % 1000000).zfill(6)],
                second=[str((base + k * 111) % 1000000).zfill(6) for k in range(1, 6)],
                third=[str((base + k * 223) % 1000000).zfill(6) for k in range(1, 11)],
                fourth=[str((base + k * 331) % 1000000).zfill(6) for k in range(1, 51)],
                fifth=[str((base + k * 443) % 1000000).zfill(6) for k in range(1, 101)],
                front3=["111", "222"],
                last3=["333", "444"],
                last2=str(i % 100).zfill(2),
                sources=["test"],
            )
        )
        if i % 2 == 1:
            month += 1
            if month > 12:
                month = 1
                year += 1
    return out


def _synthetic_draws(count: int = 80) -> list[DrawRecord]:
    draws: list[DrawRecord] = []
    year = 2022
    month = 1
    for i in range(count):
        day = 1 if i % 2 == 0 else 16
        d_str = f"{year:04d}-{month:02d}-{day:02d}"
        draws.append(
            DrawRecord(
                draw_date=d_str,
                status="final",
                first=str((123456 + i * 7919) % 1000000).zfill(6),
                front3=[str((100 + i * 17) % 1000).zfill(3), str((200 + i * 31) % 1000).zfill(3)],
                last3=[str((300 + i * 23) % 1000).zfill(3), str((400 + i * 41) % 1000).zfill(3)],
                last2=str((i * 37 + 5) % 100).zfill(2),
                sources=["test"],
            )
        )
        if i % 2 == 1:
            month += 1
            if month > 12:
                month = 1
                year += 1
    return draws


def test_build_prediction_structure_and_determinism():
    draws = _synthetic_draws(80)
    full_draws = _synthetic_full_draws(30)
    bt = BacktestSummary(
        last2=BacktestMetric(draws_evaluated=32, hits_top5=2, hit_rate=0.0625, baseline_rate=0.05),
        last3=BacktestMetric(draws_evaluated=32, hits_top5=0, hit_rate=0.0, baseline_rate=0.01),
        front3=BacktestMetric(draws_evaluated=32, hits_top5=0, hit_rate=0.0, baseline_rate=0.01),
        tier1to5=BacktestMetric(draws_evaluated=10, hits_top5=0, hit_rate=0.0, baseline_rate=0.00084),
    )
    p1 = build_prediction(draws, "2026-12-30", bt, full_history=full_draws)
    p2 = build_prediction(draws, "2026-12-30", bt, full_history=full_draws)

    assert len(p1.prizes.last2) == 5
    assert len(p1.prizes.last3) == 5
    assert len(p1.prizes.front3) == 5
    assert len(p1.prizes.first6) == 5
    assert len(p1.prizes.first6_positional) == 6
    assert len(p1.prizes.tier1to5) == 5
    assert len(p1.prizes.tier1to5_positional) == 6
    assert all(len(pos.digits) == 3 for pos in p1.prizes.first6_positional)
    assert all(len(pos.digits) == 3 for pos in p1.prizes.tier1to5_positional)
    assert [x.number for x in p1.prizes.last2] == [x.number for x in p2.prizes.last2]
    assert [x.number for x in p1.prizes.first6] == [x.number for x in p2.prizes.first6]
    assert [x.number for x in p1.prizes.tier1to5] == [x.number for x in p2.prizes.tier1to5]
    assert all(0 <= x.score <= 100 for x in p1.prizes.last2)
    assert len({x.number for x in p1.prizes.first6}) == 5
    assert len({x.number for x in p1.prizes.tier1to5}) == 5
    assert len(full_draws[0].all_six_digit_winners()) == 168
