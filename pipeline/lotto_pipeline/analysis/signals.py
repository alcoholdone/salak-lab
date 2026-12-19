"""Statistical signal extractors (S1-S7) for Thai Government Lottery."""

from __future__ import annotations

import math
from typing import Sequence

import numpy as np

from lotto_pipeline.models import DrawRecord, FullDrawRecord

EWMA_DECAY = 0.94  # ~48 draw effective window


def zscore(values: np.ndarray) -> np.ndarray:
    """Safely normalize array to z-scores."""
    mean = float(np.mean(values))
    std = float(np.std(values))
    if std < 1e-12:
        return np.zeros_like(values, dtype=np.float64)
    return (values - mean) / std


def scale_0_100(raw_z: np.ndarray) -> np.ndarray:
    """Map z-scores monotonically to [0, 100] via soft logistic scaling."""
    # z=0 -> 50, z=2 -> 84.5, z=-2 -> 15.5, bounded cleanly in (0, 100)
    clamped = np.clip(raw_z, -5.0, 5.0)
    return np.round(100.0 / (1.0 + np.exp(-0.85 * clamped)), 1)


def compute_pool_signals(
    history: Sequence[DrawRecord],
    prize: str,
    target_month: int,
    pool_size: int,
    width: int,
    tips_for_draw: dict | None = None,
    source_weights: dict[str, float] | None = None,
) -> tuple[dict[str, np.ndarray], list[str | None], list[int | None], list[float | None], list[list[str]]]:
    """Compute signals S1, S2, S3, S4, S6, S7 for every number 0..pool_size-1.

    Returns:
      signals: dict of signal_name -> np.ndarray shape (pool_size,) (raw values)
      last_seen: list of ISO date strings or None
      gaps: list of draws since last seen (or None if never seen)
      mean_gaps: list of historical mean gap per number
      sources_by_num: list of source IDs predicting each number
    """
    relevant: list[tuple[DrawRecord, list[str]]] = []
    for d in history:
        if d.status != "final":
            continue
        if prize == "last2" and d.last2:
            relevant.append((d, [d.last2]))
        elif prize == "last3" and d.last3:
            relevant.append((d, d.last3))
        elif prize == "front3" and d.front3:
            relevant.append((d, d.front3))

    n_draws = len(relevant)
    counts = np.zeros(pool_size, dtype=np.float64)
    month_counts = np.zeros(pool_size, dtype=np.float64)
    month_draws = 0
    ewma = np.zeros(pool_size, dtype=np.float64)
    last_idx = np.full(pool_size, -1, dtype=np.int64)
    last_seen: list[str | None] = [None] * pool_size
    total_hits = 0

    for idx, (draw, nums) in enumerate(relevant):
        is_target_month = int(draw.draw_date[5:7]) == target_month
        if is_target_month:
            month_draws += 1
        age = (n_draws - 1) - idx
        w = EWMA_DECAY ** age
        for num in nums:
            val = int(num)
            if 0 <= val < pool_size:
                counts[val] += 1.0
                ewma[val] += w
                last_idx[val] = idx
                last_seen[val] = draw.draw_date
                total_hits += 1
                if is_target_month:
                    month_counts[val] += 1.0

    # S1: Bayesian-smoothed long-term frequency
    alpha = 1.0
    s1_freq = (counts + alpha) / (max(total_hits, 1) + alpha * pool_size)

    # S2: Recency / Hot (EWMA)
    s2_hot = ewma

    # S3: Gap ratio (draws since last appearance / expected mean gap)
    avg_hits_per_draw = (total_hits / n_draws) if n_draws > 0 else 1.0
    expected_gap = (pool_size / max(avg_hits_per_draw, 1e-6)) if n_draws > 0 else float(pool_size)
    gaps: list[int | None] = []
    mean_gaps: list[float | None] = []
    s3_gap = np.zeros(pool_size, dtype=np.float64)
    for i in range(pool_size):
        if last_idx[i] >= 0:
            g = (n_draws - 1) - int(last_idx[i])
            gaps.append(g)
            # Bayesian-smoothed personal mean gap
            personal_mean = (n_draws + expected_gap) / (counts[i] + 1.0)
            mean_gaps.append(round(float(personal_mean), 1))
            s3_gap[i] = min(g / max(personal_mean, 1.0), 4.0)
        else:
            gaps.append(None)
            mean_gaps.append(round(float(expected_gap), 1) if n_draws > 0 else None)
            s3_gap[i] = min(n_draws / max(expected_gap, 1.0), 4.0) if n_draws > 0 else 0.0

    # S4: Same-month seasonality (Bayesian-smoothed)
    s4_month = (month_counts + 0.5) / (max(month_draws, 1) + 0.5 * pool_size)

    # S6: Pattern carry-over (digit overlap & reverse pair from latest draw)
    s6_carry = np.zeros(pool_size, dtype=np.float64)
    if relevant:
        prev_nums = relevant[-1][1]
        prev_digits = set("".join(prev_nums))
        prev_reverses = {n[::-1] for n in prev_nums}
        for i in range(pool_size):
            code = str(i).zfill(width)
            overlap = sum(1 for ch in set(code) if ch in prev_digits)
            rev_bonus = 0.5 if code in prev_reverses else 0.0
            s6_carry[i] = overlap / width + rev_bonus

    # S7: Consensus across guru sources
    s7_consensus = np.zeros(pool_size, dtype=np.float64)
    sources_by_num: list[list[str]] = [[] for _ in range(pool_size)]
    weights_map = source_weights or {}
    if tips_for_draw:
        for src in tips_for_draw.get("sources") or []:
            sid = src["id"]
            sw = float(weights_map.get(sid, 1.0))
            picked = (src.get("numbers") or {}).get(prize) or []
            for num in picked:
                if len(num) == width and num.isdigit():
                    val = int(num)
                    if 0 <= val < pool_size:
                        s7_consensus[val] += sw
                        sources_by_num[val].append(sid)

    return (
        {
            "freq": s1_freq,
            "hot": s2_hot,
            "gap": s3_gap,
            "month": s4_month,
            "carry": s6_carry,
            "consensus": s7_consensus,
        },
        last_seen,
        gaps,
        mean_gaps,
        sources_by_num,
    )


def compute_first6_digit_signals(
    history: Sequence[DrawRecord], target_month: int
) -> tuple[np.ndarray, dict[str, np.ndarray]]:
    """Compute S5 positional digit scores shape (6, 10) for 1st prize.

    Blends long-term positional frequency, EWMA recency, and same-month seasonality.
    """
    relevant = [d for d in history if d.status == "final" and len(d.first) == 6]
    n_draws = len(relevant)
    counts = np.zeros((6, 10), dtype=np.float64)
    ewma = np.zeros((6, 10), dtype=np.float64)
    month_counts = np.zeros((6, 10), dtype=np.float64)
    month_draws = 0

    for idx, d in enumerate(relevant):
        is_target_month = int(d.draw_date[5:7]) == target_month
        if is_target_month:
            month_draws += 1
        w = EWMA_DECAY ** ((n_draws - 1) - idx)
        for pos in range(6):
            dig = int(d.first[pos])
            counts[pos, dig] += 1.0
            ewma[pos, dig] += w
            if is_target_month:
                month_counts[pos, dig] += 1.0

    freq = (counts + 1.0) / (max(n_draws, 1) + 10.0)
    month = (month_counts + 0.5) / (max(month_draws, 1) + 5.0)

    blended = np.zeros((6, 10), dtype=np.float64)
    for pos in range(6):
        z_f = zscore(freq[pos])
        z_h = zscore(ewma[pos])
        z_m = zscore(month[pos])
        blended[pos] = 0.45 * z_f + 0.35 * z_h + 0.20 * z_m

    return blended, {"freq": freq, "hot": ewma, "month": month}


def compute_tier1to5_digit_signals(
    full_history: Sequence[FullDrawRecord], target_month: int
) -> tuple[np.ndarray, dict[str, np.ndarray]]:
    """Compute positional digit scores shape (6, 10) across all 168 6-digit prizes (tiers 1–5)."""
    n_draws = len(full_history)
    counts = np.zeros((6, 10), dtype=np.float64)
    ewma = np.zeros((6, 10), dtype=np.float64)
    month_counts = np.zeros((6, 10), dtype=np.float64)
    month_winners = 0
    total_winners = 0

    for idx, d in enumerate(full_history):
        is_target_month = int(d.draw_date[5:7]) == target_month
        w = EWMA_DECAY ** ((n_draws - 1) - idx)
        winners = d.all_six_digit_winners()
        total_winners += len(winners)
        if is_target_month:
            month_winners += len(winners)
        for num in winners:
            if len(num) != 6:
                continue
            for pos in range(6):
                dig = int(num[pos])
                counts[pos, dig] += 1.0
                ewma[pos, dig] += w
                if is_target_month:
                    month_counts[pos, dig] += 1.0

    freq = (counts + 1.0) / (max(total_winners, 1) + 10.0)
    month = (month_counts + 0.5) / (max(month_winners, 1) + 5.0)

    blended = np.zeros((6, 10), dtype=np.float64)
    for pos in range(6):
        z_f = zscore(freq[pos])
        z_h = zscore(ewma[pos])
        z_m = zscore(month[pos])
        blended[pos] = 0.45 * z_f + 0.35 * z_h + 0.20 * z_m

    return blended, {"freq": freq, "hot": ewma, "month": month, "counts": counts}


def build_all6_positional_stats(full_history: Sequence[FullDrawRecord]) -> dict:
    """Summarize positional digit counts (6x10) across all 168 6-digit prizes."""
    counts = np.zeros((6, 10), dtype=np.int64)
    total_winners = 0
    for d in full_history:
        winners = d.all_six_digit_winners()
        total_winners += len(winners)
        for num in winners:
            if len(num) != 6:
                continue
            for pos in range(6):
                counts[pos, int(num[pos])] += 1

    return {
        "total_draws": len(full_history),
        "total_winners": total_winners,
        "date_from": full_history[0].draw_date if full_history else None,
        "date_to": full_history[-1].draw_date if full_history else None,
        "positions": [
            {
                "position": pos + 1,
                "counts": [int(counts[pos, dig]) for dig in range(10)],
            }
            for pos in range(6)
        ],
    }


def build_last2_matrix(
    history: Sequence[DrawRecord], target_month: int | None = None
) -> dict:
    """Build 00–99 matrix summary for the 10x10 heatmap on /stats."""
    relevant = [d for d in history if d.status == "final" and len(d.last2) == 2]
    n_draws = len(relevant)
    counts = np.zeros(100, dtype=np.int64)
    ewma = np.zeros(100, dtype=np.float64)
    last_idx = np.full(100, -1, dtype=np.int64)
    last_seen: list[str | None] = [None] * 100
    month_counts = [[0] * 12 for _ in range(100)]

    for idx, d in enumerate(relevant):
        val = int(d.last2)
        m = int(d.draw_date[5:7]) - 1
        counts[val] += 1
        ewma[val] += EWMA_DECAY ** ((n_draws - 1) - idx)
        last_idx[val] = idx
        last_seen[val] = d.draw_date
        if 0 <= m < 12:
            month_counts[val][m] += 1

    hot_scores = scale_0_100(zscore(ewma))
    expected_gap = 100.0
    cells: list[dict] = []
    for i in range(100):
        gap = (n_draws - 1) - int(last_idx[i]) if last_idx[i] >= 0 else None
        personal_mean = round((n_draws + expected_gap) / (int(counts[i]) + 1.0), 1)
        cells.append(
            {
                "number": str(i).zfill(2),
                "count": int(counts[i]),
                "last_seen_date": last_seen[i],
                "gap": gap,
                "mean_gap": personal_mean,
                "hot_score": float(hot_scores[i]),
                "month_counts": month_counts[i],
            }
        )

    return {
        "total_draws": n_draws,
        "date_from": relevant[0].draw_date if relevant else None,
        "date_to": relevant[-1].draw_date if relevant else None,
        "target_month": target_month,
        "cells": cells,
    }


def _safe_log_prob(val: float) -> float:
    return math.log(max(val, 1e-12))
