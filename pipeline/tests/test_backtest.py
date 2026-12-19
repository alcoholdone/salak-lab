from lotto_pipeline.analysis.backtest import run_walk_forward_backtest
from lotto_pipeline.models import DrawRecord, FullDrawRecord


def test_walk_forward_no_leakage():
    draws: list[DrawRecord] = []
    full_draws: list[FullDrawRecord] = []
    year, month = 2020, 1
    for i in range(90):
        day = 1 if i % 2 == 0 else 16
        d_str = f"{year:04d}-{month:02d}-{day:02d}"
        base = (i * 104729) % 1000000
        f3 = [str((i * 13) % 1000).zfill(3), str((i * 29 + 500) % 1000).zfill(3)]
        l3 = [str((i * 19) % 1000).zfill(3), str((i * 43 + 200) % 1000).zfill(3)]
        l2 = str((i * 17) % 100).zfill(2)
        draws.append(
            DrawRecord(
                draw_date=d_str,
                status="final",
                first=str(base).zfill(6),
                front3=f3,
                last3=l3,
                last2=l2,
                sources=["test"],
            )
        )
        if i >= 50:
            full_draws.append(
                FullDrawRecord(
                    draw_date=d_str,
                    first=str(base).zfill(6),
                    near1=[str((base - 1) % 1000000).zfill(6), str((base + 1) % 1000000).zfill(6)],
                    second=[str((base + k * 7) % 1000000).zfill(6) for k in range(1, 6)],
                    third=[str((base + k * 11) % 1000000).zfill(6) for k in range(1, 11)],
                    fourth=[str((base + k * 13) % 1000000).zfill(6) for k in range(1, 51)],
                    fifth=[str((base + k * 17) % 1000000).zfill(6) for k in range(1, 101)],
                    front3=f3,
                    last3=l3,
                    last2=l2,
                    sources=["test"],
                )
            )
        if i % 2 == 1:
            month += 1
            if month > 12:
                month = 1
                year += 1

    bt = run_walk_forward_backtest(draws, warmup=48, max_eval=40, full_draws=full_draws)
    assert bt.last2.draws_evaluated == 40
    assert 0.0 <= bt.last2.hit_rate <= 1.0
    assert bt.last2.baseline_rate == 0.05
    assert bt.last3.baseline_rate == 0.01
    assert bt.front3.baseline_rate == 0.01
    assert bt.tier1to5.baseline_rate == 0.00084
    assert bt.tier1to5.draws_evaluated == 16
    assert bt.last2.hits_top5 <= bt.last2.draws_evaluated
