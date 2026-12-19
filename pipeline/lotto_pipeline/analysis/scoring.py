"""7-signal scoring engine & beam search for Thai Government Lottery."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Sequence

import numpy as np

from lotto_pipeline import __version__
from lotto_pipeline.analysis.signals import (
    compute_first6_digit_signals,
    compute_pool_signals,
    compute_tier1to5_digit_signals,
    scale_0_100,
    zscore,
)
from lotto_pipeline.models import (
    BacktestSummary,
    DrawRecord,
    FullDrawRecord,
    PositionalDigit,
    PositionTop,
    PredictionRecord,
    PrizePredictions,
    TopItem,
    Weights,
)

# Relative weights within statistical component (sum = 1.0)
STATS_WEIGHTS = {
    "freq": 0.30,
    "hot": 0.28,
    "gap": 0.18,
    "month": 0.14,
    "carry": 0.10,
}

DEFAULT_STATS_SHARE = 0.70
DEFAULT_CONSENSUS_SHARE = 0.30

POSITION_LABELS = [
    "หลักแสน",
    "หลักหมื่น",
    "หลักพัน",
    "หลักร้อย",
    "หลักสิบ",
    "หลักหน่วย",
]


def score_pool(
    history: Sequence[DrawRecord],
    prize: str,
    target_month: int,
    top_k: int = 5,
    tips_for_draw: dict | None = None,
    source_weights: dict[str, float] | None = None,
    stats_share: float = DEFAULT_STATS_SHARE,
    consensus_share: float = DEFAULT_CONSENSUS_SHARE,
) -> tuple[list[TopItem], bool]:
    """Score a prize pool ('last2', 'last3', 'front3') and return Top-K items."""
    width = 2 if prize == "last2" else 3
    pool_size = 100 if width == 2 else 1000

    raw_signals, last_seen, gaps, mean_gaps, sources_by_num = compute_pool_signals(
        history=history,
        prize=prize,
        target_month=target_month,
        pool_size=pool_size,
        width=width,
        tips_for_draw=tips_for_draw,
        source_weights=source_weights,
    )

    z_signals = {name: zscore(arr) for name, arr in raw_signals.items()}
    z_stats = np.zeros(pool_size, dtype=np.float64)
    for name, w in STATS_WEIGHTS.items():
        z_stats += w * z_signals[name]

    has_consensus = bool(np.any(raw_signals["consensus"] > 0))
    if has_consensus:
        eff_stats = stats_share
        eff_cons = consensus_share
    else:
        eff_stats = 1.0
        eff_cons = 0.0

    z_combined = eff_stats * z_stats + eff_cons * z_signals["consensus"]
    scores_total = scale_0_100(z_combined)
    scores_stats = scale_0_100(z_stats)
    scores_cons = scale_0_100(z_signals["consensus"]) if has_consensus else np.zeros(pool_size)

    # Deterministic tie-breaking: higher combined score, higher stats score, lower number
    indices = sorted(
        range(pool_size),
        key=lambda i: (-float(z_combined[i]), -float(z_stats[i]), i),
    )[:top_k]

    items: list[TopItem] = []
    for i in indices:
        sig_breakdown = {
            name: round(float(z_signals[name][i]), 3)
            for name in ("freq", "hot", "gap", "month", "carry", "consensus")
        }
        items.append(
            TopItem(
                number=str(i).zfill(width),
                score=float(scores_total[i]),
                stats_score=float(scores_stats[i]),
                consensus_score=float(scores_cons[i]) if has_consensus else 0.0,
                signals=sig_breakdown,
                last_seen_date=last_seen[i],
                gap=gaps[i],
                mean_gap=mean_gaps[i],
                sources=sources_by_num[i],
            )
        )
    return items, has_consensus


def _beam_search_6digit(
    blended_z: np.ndarray,
    raw_parts: dict[str, np.ndarray],
    top_k: int = 5,
    top_digits_per_pos: int = 3,
    beam_width: int = 24,
) -> tuple[list[TopItem], list[PositionTop]]:
    pos_scores_100 = np.vstack([scale_0_100(blended_z[p]) for p in range(6)])

    positional: list[PositionTop] = []
    for pos in range(6):
        ranked = sorted(range(10), key=lambda d: (-float(blended_z[pos, d]), d))[
            :top_digits_per_pos
        ]
        positional.append(
            PositionTop(
                position=pos + 1,
                label=POSITION_LABELS[pos],
                digits=[
                    PositionalDigit(
                        digit=str(d),
                        score=float(pos_scores_100[pos, d]),
                    )
                    for d in ranked
                ],
            )
        )

    beams: list[tuple[float, str]] = [(0.0, "")]
    for pos in range(6):
        next_beams: list[tuple[float, str]] = []
        top_pos_digits = sorted(range(10), key=lambda d: (-float(blended_z[pos, d]), d))[:6]
        for total_z, prefix in beams:
            for d in top_pos_digits:
                d_str = str(d)
                repeat_penalty = -0.35 if prefix.count(d_str) >= 2 else 0.0
                next_beams.append((total_z + float(blended_z[pos, d]) + repeat_penalty, prefix + d_str))
        next_beams.sort(key=lambda x: (-x[0], x[1]))
        beams = next_beams[:beam_width]

    final_items: list[TopItem] = []
    seen: set[str] = set()
    for total_z, num in beams:
        if num in seen:
            continue
        seen.add(num)
        avg_z = total_z / 6.0
        sc = float(scale_0_100(np.array([avg_z * 1.4]))[0])
        freq_avg = float(np.mean([raw_parts["freq"][p, int(num[p])] for p in range(6)]))
        hot_avg = float(np.mean([raw_parts["hot"][p, int(num[p])] for p in range(6)]))
        month_avg = float(np.mean([raw_parts["month"][p, int(num[p])] for p in range(6)]))
        final_items.append(
            TopItem(
                number=num,
                score=sc,
                stats_score=sc,
                consensus_score=0.0,
                signals={
                    "positional": round(avg_z, 3),
                    "freq": round(freq_avg, 3),
                    "hot": round(hot_avg, 3),
                    "month": round(month_avg, 3),
                },
                last_seen_date=None,
                gap=None,
                mean_gap=None,
                sources=[],
            )
        )
        if len(final_items) >= top_k:
            break

    return final_items, positional


def score_first6(
    history: Sequence[DrawRecord],
    target_month: int,
    top_k: int = 5,
    top_digits_per_pos: int = 3,
    beam_width: int = 24,
) -> tuple[list[TopItem], list[PositionTop]]:
    """Compute BOTH Top-K 6-digit combinations (beam search) and Top-3 per position."""
    blended_z, raw_parts = compute_first6_digit_signals(history, target_month)
    return _beam_search_6digit(blended_z, raw_parts, top_k, top_digits_per_pos, beam_width)


def score_tier1to5(
    full_history: Sequence[FullDrawRecord],
    target_month: int,
    top_k: int = 5,
    top_digits_per_pos: int = 3,
    beam_width: int = 24,
) -> tuple[list[TopItem], list[PositionTop]]:
    """Compute Top-K 6-digit sets & positional Top-3 across all 168 6-digit prizes (tiers 1–5)."""
    blended_z, raw_parts = compute_tier1to5_digit_signals(full_history, target_month)
    return _beam_search_6digit(blended_z, raw_parts, top_k, top_digits_per_pos, beam_width)


def build_prediction(
    history: Sequence[DrawRecord],
    draw_date: str,
    backtest: BacktestSummary,
    tips_for_draw: dict | None = None,
    source_weights: dict[str, float] | None = None,
    stats_share: float = DEFAULT_STATS_SHARE,
    consensus_share: float = DEFAULT_CONSENSUS_SHARE,
    full_history: Sequence[FullDrawRecord] | None = None,
) -> PredictionRecord:
    """Generate full PredictionRecord for `draw_date` using `history` strictly before it."""
    target_month = int(draw_date[5:7])
    past = [d for d in history if d.status == "final" and d.draw_date < draw_date]
    past_full = [d for d in (full_history or []) if d.draw_date < draw_date]

    last2, c2 = score_pool(
        past, "last2", target_month, 5, tips_for_draw, source_weights, stats_share, consensus_share
    )
    last3, c3 = score_pool(
        past, "last3", target_month, 5, tips_for_draw, source_weights, stats_share, consensus_share
    )
    front3, cf3 = score_pool(
        past, "front3", target_month, 5, tips_for_draw, source_weights, stats_share, consensus_share
    )
    first6, first6_pos = score_first6(past, target_month, top_k=5, top_digits_per_pos=3)
    tier1to5, tier1to5_pos = score_tier1to5(past_full, target_month, top_k=5, top_digits_per_pos=3)

    any_consensus = c2 or c3 or cf3
    eff_weights = (
        Weights(stats=stats_share, consensus=consensus_share)
        if any_consensus
        else Weights(stats=1.0, consensus=0.0)
    )

    return PredictionRecord(
        draw_date=draw_date,
        generated_at=datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        model_version=__version__,
        weights=eff_weights,
        prizes=PrizePredictions(
            last2=last2,
            last3=last3,
            front3=front3,
            first6=first6,
            first6_positional=first6_pos,
            tier1to5=tier1to5,
            tier1to5_positional=tier1to5_pos,
        ),
        backtest=backtest,
    )
