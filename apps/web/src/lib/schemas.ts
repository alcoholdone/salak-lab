import { z } from "zod";

export const DrawSchema = z.object({
  draw_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["scheduled", "partial", "final", "unverified"]),
  first: z.string().regex(/^(\d{6}|)$/),
  front3: z.array(z.string().regex(/^\d{3}$/)),
  last3: z.array(z.string().regex(/^\d{3}$/)),
  last2: z.string().regex(/^(\d{2}|)$/),
  sources: z.array(z.string()),
  note: z.string().optional(),
});

export type DrawRecord = z.infer<typeof DrawSchema>;

export const DrawListSchema = z.array(DrawSchema);

export const FullDrawSchema = z.object({
  draw_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  first: z.string().regex(/^\d{6}$/),
  near1: z.array(z.string().regex(/^\d{6}$/)),
  second: z.array(z.string().regex(/^\d{6}$/)),
  third: z.array(z.string().regex(/^\d{6}$/)),
  fourth: z.array(z.string().regex(/^\d{6}$/)),
  fifth: z.array(z.string().regex(/^\d{6}$/)),
  front3: z.array(z.string().regex(/^\d{3}$/)),
  last3: z.array(z.string().regex(/^\d{3}$/)),
  last2: z.string().regex(/^\d{2}$/),
  sources: z.array(z.string()),
});

export type FullDrawRecord = z.infer<typeof FullDrawSchema>;

export const FullDrawListSchema = z.array(FullDrawSchema);

export const TopItemSchema = z.object({
  number: z.string(),
  score: z.number().min(0).max(100),
  stats_score: z.number().min(0).max(100),
  consensus_score: z.number().min(0).max(100),
  signals: z.record(z.string(), z.number()),
  last_seen_date: z.string().nullable(),
  gap: z.number().int().nullable(),
  mean_gap: z.number().nullable(),
  sources: z.array(z.string()),
});

export type TopItem = z.infer<typeof TopItemSchema>;

export const PositionTopSchema = z.object({
  position: z.number().int().min(1).max(6),
  label: z.string(),
  digits: z.array(
    z.object({
      digit: z.string().regex(/^\d$/),
      score: z.number().min(0).max(100),
    })
  ),
});

export type PositionTop = z.infer<typeof PositionTopSchema>;

export const BacktestMetricSchema = z.object({
  draws_evaluated: z.number().int().min(0),
  hits_top5: z.number().int().min(0),
  hit_rate: z.number().min(0).max(1),
  baseline_rate: z.number().min(0).max(1),
});

export type BacktestMetric = z.infer<typeof BacktestMetricSchema>;

export const PredictionSchema = z.object({
  draw_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  generated_at: z.string(),
  model_version: z.string(),
  weights: z.object({
    stats: z.number().min(0).max(1),
    consensus: z.number().min(0).max(1),
  }),
  prizes: z.object({
    last2: z.array(TopItemSchema),
    last3: z.array(TopItemSchema),
    front3: z.array(TopItemSchema),
    first6: z.array(TopItemSchema),
    first6_positional: z.array(PositionTopSchema).length(6),
    tier1to5: z.array(TopItemSchema),
    tier1to5_positional: z.array(PositionTopSchema).length(6),
  }),
  backtest: z.object({
    last2: BacktestMetricSchema,
    last3: BacktestMetricSchema,
    front3: BacktestMetricSchema,
    tier1to5: BacktestMetricSchema,
  }),
});

export type PredictionRecord = z.infer<typeof PredictionSchema>;

export const DataIndexSchema = z.object({
  generated_at: z.string(),
  last_final_draw: z.string().nullable(),
  next_draw: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  next_draw_rescheduled_reason: z.string().nullable().optional(),
  available_years: z.array(z.number().int()),
  total_draws: z.number().int().min(0),
  latest_prediction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export type DataIndex = z.infer<typeof DataIndexSchema>;

export const LatestPayloadSchema = z.object({
  generated_at: z.string(),
  draw: DrawSchema,
  next_draw: z.object({
    draw_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    is_rescheduled: z.boolean(),
    reason: z.string().nullable().optional(),
  }),
  total_draws: z.number().int().min(0),
});

export type LatestPayload = z.infer<typeof LatestPayloadSchema>;

export const MatrixCellSchema = z.object({
  number: z.string().regex(/^\d{2}$/),
  count: z.number().int().min(0),
  last_seen_date: z.string().nullable(),
  gap: z.number().int().nullable(),
  mean_gap: z.number().nullable(),
  hot_score: z.number(),
  month_counts: z.array(z.number().int().min(0)).length(12),
});

export type MatrixCell = z.infer<typeof MatrixCellSchema>;

export const Last2MatrixSchema = z.object({
  total_draws: z.number().int().min(0),
  date_from: z.string().nullable(),
  date_to: z.string().nullable(),
  target_month: z.number().int().min(1).max(12).nullable(),
  cells: z.array(MatrixCellSchema).length(100),
});

export type Last2Matrix = z.infer<typeof Last2MatrixSchema>;

export const SourceEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  is_demo: z.boolean().optional(),
  extraction_method: z.string().optional(),
  published_at: z.string().nullable().optional(),
  draws_tracked: z.number().int().min(0),
  draws_evaluated: z.number().int().min(0),
  hits_last2: z.number().int().min(0),
  picks_last2: z.number().int().min(0),
  hits_last3: z.number().int().min(0),
  picks_last3: z.number().int().min(0),
  hits_front3: z.number().int().min(0),
  picks_front3: z.number().int().min(0),
  latest_draw: z.string(),
  hit_rate_last2: z.number().nullable(),
  weight: z.number(),
});

export type SourceEntry = z.infer<typeof SourceEntrySchema>;

export const SourcesFileSchema = z.object({
  sources: z.array(SourceEntrySchema),
});

export const TipDocSchema = z.object({
  draw_date: z.string(),
  captured_at: z.string().optional(),
  note: z.string().nullable().optional(),
  sources: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      url: z.string(),
      note: z.string().nullable().optional(),
      is_demo: z.boolean().optional(),
      extraction_method: z.string().optional(),
      published_at: z.string().nullable().optional(),
      numbers: z.object({
        last2: z.array(z.string()),
        last3: z.array(z.string()),
        front3: z.array(z.string()),
        first6: z.array(z.string()),
      }),
    })
  ),
});

export type TipDoc = z.infer<typeof TipDocSchema>;

export const DetailedBacktestSchema = z.object({
  draws_evaluated: z.number().int().min(0),
  baseline_rate: z.number().min(0).max(1),
  signals: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      draws_evaluated: z.number().int().min(0),
      hits_top5: z.number().int().min(0),
      hit_rate: z.number().min(0).max(1),
      baseline_rate: z.number().min(0).max(1),
    })
  ),
  by_year: z.array(
    z.object({
      year: z.number().int(),
      draws_evaluated: z.number().int().min(0),
      hits_top5: z.number().int().min(0),
      hit_rate: z.number().min(0).max(1),
    })
  ),
});

export type DetailedBacktest = z.infer<typeof DetailedBacktestSchema>;

export const CalendarSchema = z.object({
  year: z.number().int(),
  draws: z.array(
    z.object({
      draw_date: z.string(),
      is_rescheduled: z.boolean(),
      reason: z.string().optional(),
    })
  ),
});

export type CalendarFile = z.infer<typeof CalendarSchema>;
