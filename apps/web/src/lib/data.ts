import type { z } from "zod";
import {
  CalendarSchema,
  DataIndexSchema,
  DetailedBacktestSchema,
  DrawListSchema,
  FullDrawListSchema,
  Last2MatrixSchema,
  LatestPayloadSchema,
  PredictionSchema,
  SourcesFileSchema,
  TipDocSchema,
  type CalendarFile,
  type DataIndex,
  type DetailedBacktest,
  type DrawRecord,
  type FullDrawRecord,
  type Last2Matrix,
  type LatestPayload,
  type PredictionRecord,
  type SourceEntry,
  type TipDoc,
} from "./schemas";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function dataUrl(relativePath: string, version?: string): string {
  const clean = relativePath.startsWith("/") ? relativePath : `/${relativePath}`;
  const query = version ? `?v=${encodeURIComponent(version)}` : "";
  return `${BASE_PATH}/data${clean}${query}`;
}

async function fetchParsed<T>(
  relativePath: string,
  schema: z.ZodType<T>,
  version?: string
): Promise<T> {
  const res = await fetch(dataUrl(relativePath, version), { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${relativePath}: HTTP ${res.status}`);
  }
  const raw: unknown = await res.json();
  return schema.parse(raw);
}

export async function fetchIndex(): Promise<DataIndex> {
  return fetchParsed("/index.json", DataIndexSchema);
}

export async function fetchLatest(version?: string): Promise<LatestPayload> {
  return fetchParsed("/latest.json", LatestPayloadSchema, version);
}

export async function fetchPrediction(
  drawDate: string,
  version?: string
): Promise<PredictionRecord> {
  return fetchParsed(`/predictions/${drawDate}.json`, PredictionSchema, version);
}

export async function fetchDrawsByYear(
  year: number,
  version?: string
): Promise<DrawRecord[]> {
  return fetchParsed(`/draws/${year}.json`, DrawListSchema, version);
}

export async function fetchFullDrawsByYear(
  year: number,
  version?: string
): Promise<FullDrawRecord[]> {
  try {
    return await fetchParsed(`/draws_full/${year}.json`, FullDrawListSchema, version);
  } catch {
    return [];
  }
}

export async function fetchLast2Matrix(version?: string): Promise<Last2Matrix> {
  return fetchParsed("/stats/last2_matrix.json", Last2MatrixSchema, version);
}

export async function fetchSources(version?: string): Promise<SourceEntry[]> {
  const res = await fetchParsed("/sources.json", SourcesFileSchema, version);
  return res.sources;
}

export async function fetchTipsForDraw(
  drawDate: string,
  version?: string
): Promise<TipDoc | null> {
  try {
    return await fetchParsed(`/tips/${drawDate}.json`, TipDocSchema, version);
  } catch {
    return null;
  }
}

export async function fetchDetailedBacktest(
  version?: string
): Promise<DetailedBacktest | null> {
  try {
    return await fetchParsed("/backtest/detailed.json", DetailedBacktestSchema, version);
  } catch {
    return null;
  }
}

export async function fetchCalendar(
  year: number,
  version?: string
): Promise<CalendarFile | null> {
  try {
    return await fetchParsed(`/calendar/${year}.json`, CalendarSchema, version);
  } catch {
    return null;
  }
}
