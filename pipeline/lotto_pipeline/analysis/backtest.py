"""Strict walk-forward backtester (zero future leakage)."""

from __future__ import annotations

from typing import Sequence

import numpy as np

from lotto_pipeline.analysis.scoring import STATS_WEIGHTS, score_pool, score_tier1to5
from lotto_pipeline.analysis.signals import compute_pool_signals, zscore
from lotto_pipeline.models import BacktestMetric, BacktestSummary, DrawRecord, FullDrawRecord

WARMUP_DRAWS = 48

# Theoretical random baseline hit probability when picking Top-5 distinct numbers:
# - last2: 1 winning number out of 100 -> 5/100 = 0.05
# - last3 (post-2015): 2 winning numbers out of 1000 -> ~0.01
# - front3 (post-2015): 2 winning numbers out of 1000 -> ~0.01
# - tier1to5: 168 winning 6-digit numbers out of 1,000,000 -> 1 - (1 - 168/1e6)^5 ≈ 0.00084
BASELINE_RATES = {
    "last2": 0.05,
    "last3": 0.01,
    "front3": 0.01,
    "tier1to5": 0.00084,
}


def run_walk_forward_backtest(
    draws: Sequence[DrawRecord],
    warmup: int = WARMUP_DRAWS,
    max_eval: int = 240,
    full_draws: Sequence[FullDrawRecord] | None = None,
) -> BacktestSummary:
    """Evaluate Top-5 statistical picks using strictly past draws (< draw t)."""
    finals = sorted([d for d in draws if d.status == "final"], key=lambda d: d.draw_date)

    def _eval_prize(prize: str) -> BacktestMetric:
        if prize == "front3":
            pool_draws = [d for d in finals if len(d.front3) > 0]
        elif prize == "last3":
            pool_draws = [d for d in finals if len(d.last3) > 0]
        else:
            pool_draws = [d for d in finals if len(d.last2) == 2]

        start_idx = max(warmup, len(pool_draws) - max_eval)
        if len(pool_draws) <= start_idx:
            return BacktestMetric(
                draws_evaluated=0,
                hits_top5=0,
                hit_rate=0.0,
                baseline_rate=BASELINE_RATES[prize],
            )

        evaluated = 0
        hits = 0
        for idx in range(start_idx, len(pool_draws)):
            target = pool_draws[idx]
            past = pool_draws[:idx]  # strictly prior draws only
            target_month = int(target.draw_date[5:7])
            top5, _ = score_pool(
                history=past,
                prize=prize,
                target_month=target_month,
                top_k=5,
                tips_for_draw=None,
                stats_share=1.0,
                consensus_share=0.0,
            )
            picked = {item.number for item in top5}
            if prize == "last2":
                won = target.last2 in picked
            elif prize == "last3":
                won = any(n in picked for n in target.last3)
            else:
                won = any(n in picked for n in target.front3)
            evaluated += 1
            if won:
                hits += 1

        return BacktestMetric(
            draws_evaluated=evaluated,
            hits_top5=hits,
            hit_rate=round(hits / evaluated, 4) if evaluated > 0 else 0.0,
            baseline_rate=BASELINE_RATES[prize],
        )

    def _eval_tier1to5() -> BacktestMetric:
        sorted_full = sorted(full_draws or [], key=lambda d: d.draw_date)
        start_idx = max(min(warmup, 24), len(sorted_full) - max_eval)
        if len(sorted_full) <= start_idx or start_idx < 1:
            return BacktestMetric(
                draws_evaluated=0,
                hits_top5=0,
                hit_rate=0.0,
                baseline_rate=BASELINE_RATES["tier1to5"],
            )

        evaluated = 0
        hits = 0
        for idx in range(start_idx, len(sorted_full)):
            target = sorted_full[idx]
            past = sorted_full[:idx]
            target_month = int(target.draw_date[5:7])
            top5, _ = score_tier1to5(past, target_month=target_month, top_k=5)
            picked = {item.number for item in top5}
            winners = set(target.all_six_digit_winners())
            evaluated += 1
            if picked & winners:
                hits += 1

        return BacktestMetric(
            draws_evaluated=evaluated,
            hits_top5=hits,
            hit_rate=round(hits / evaluated, 4) if evaluated > 0 else 0.0,
            baseline_rate=BASELINE_RATES["tier1to5"],
        )

    return BacktestSummary(
        last2=_eval_prize("last2"),
        last3=_eval_prize("last3"),
        front3=_eval_prize("front3"),
        tier1to5=_eval_tier1to5(),
    )


SIGNAL_LABELS_TH = {
    "freq": "ความถี่ระยะยาว (20 ปี)",
    "hot": "ความแรงช่วงล่าสุด (EWMA)",
    "gap": "รอบที่หายไป (Overdue)",
    "month": "สถิติงวดเดือนเดียวกัน",
    "carry": "ความเชื่อมโยงงวดก่อน",
    "combined": "รวมทุกสัญญาณ (Stats)",
}


def run_detailed_last2_backtest(
    draws: Sequence[DrawRecord],
    warmup: int = WARMUP_DRAWS,
    max_eval: int = 240,
) -> dict:
    """Compute per-signal walk-forward Top-5 hit rates and yearly breakdown for last2."""
    finals = sorted(
        [d for d in draws if d.status == "final" and len(d.last2) == 2],
        key=lambda d: d.draw_date,
    )
    start_idx = max(warmup, len(finals) - max_eval)
    keys = ("freq", "hot", "gap", "month", "carry", "combined")
    hits = {k: 0 for k in keys}
    by_year: dict[int, dict[str, int]] = {}
    evaluated = 0

    for idx in range(start_idx, len(finals)):
        target = finals[idx]
        past = finals[:idx]
        target_month = int(target.draw_date[5:7])
        raw_sigs, _, _, _, _ = compute_pool_signals(
            history=past,
            prize="last2",
            target_month=target_month,
            pool_size=100,
            width=2,
            tips_for_draw=None,
        )
        z_sigs = {name: zscore(arr) for name, arr in raw_sigs.items()}
        combined = np.zeros(100, dtype=np.float64)
        for name, w in STATS_WEIGHTS.items():
            combined += w * z_sigs[name]

        year = int(target.draw_date[:4])
        if year not in by_year:
            by_year[year] = {"draws": 0, "hits": 0}
        by_year[year]["draws"] += 1
        evaluated += 1

        target_int = int(target.last2)
        for k in keys:
            arr = combined if k == "combined" else z_sigs[k]
            top5_idx = sorted(range(100), key=lambda i: (-float(arr[i]), i))[:5]
            if target_int in top5_idx:
                hits[k] += 1
                if k == "combined":
                    by_year[year]["hits"] += 1

    baseline = BASELINE_RATES["last2"]
    return {
        "draws_evaluated": evaluated,
        "baseline_rate": baseline,
        "signals": [
            {
                "id": k,
                "label": SIGNAL_LABELS_TH[k],
                "draws_evaluated": evaluated,
                "hits_top5": hits[k],
                "hit_rate": round(hits[k] / evaluated, 4) if evaluated > 0 else 0.0,
                "baseline_rate": baseline,
            }
            for k in keys
        ],
        "by_year": [
            {
                "year": y,
                "draws_evaluated": stats["draws"],
                "hits_top5": stats["hits"],
                "hit_rate": round(stats["hits"] / stats["draws"], 4) if stats["draws"] > 0 else 0.0,
            }
            for y, stats in sorted(by_year.items())
        ],
    }
