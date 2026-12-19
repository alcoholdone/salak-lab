"use client";

import { useMemo, useState } from "react";
import { LottoPicker, type LottoPickerOption } from "@/components/LottoPicker";
import { cn } from "@/lib/cn";
import type { Last2Matrix, MatrixCell } from "@/lib/schemas";
import { formatThaiDateShort, getThaiMonthLong, getThaiMonthShort } from "@/lib/thai-date";

type HeatmapMode = "count" | "hot" | "gap";

interface Heatmap100Props {
  matrix: Last2Matrix;
}

function getHeatTone(ratio: number, mode: HeatmapMode): string {
  const clamped = Math.max(0, Math.min(1, ratio));
  if (mode === "gap") {
    // High gap (overdue) tinted in stamp-red
    if (clamped >= 0.8) return "bg-stamp-red text-paper font-bold";
    if (clamped >= 0.55) return "bg-stamp-red/55 text-ink font-semibold";
    if (clamped >= 0.3) return "bg-stamp-red/25 text-ink";
    return "bg-paper text-ink-muted";
  }
  // Frequency & Hot tinted in ticket-green
  if (clamped >= 0.8) return "bg-ticket-green text-ticket-green-ink font-bold";
  if (clamped >= 0.55) return "bg-ticket-green/60 text-ink font-semibold";
  if (clamped >= 0.3) return "bg-ticket-green/25 text-ink";
  return "bg-paper text-ink-muted";
}

export function Heatmap100({ matrix }: Heatmap100Props) {
  const [mode, setMode] = useState<HeatmapMode>("count");
  const [monthFilter, setMonthFilter] = useState<number | "all">("all");
  const [selectedCell, setSelectedCell] = useState<MatrixCell | null>(null);

  const { minVal, maxVal, valueForCell } = useMemo(() => {
    const fn = (cell: MatrixCell): number => {
      if (monthFilter !== "all") {
        return cell.month_counts[monthFilter - 1] ?? 0;
      }
      if (mode === "hot") return cell.hot_score;
      if (mode === "gap") return cell.gap ?? matrix.total_draws;
      return cell.count;
    };
    const vals = matrix.cells.map(fn);
    return {
      minVal: Math.min(...vals),
      maxVal: Math.max(...vals),
      valueForCell: fn,
    };
  }, [matrix, mode, monthFilter]);

  const monthOptions = useMemo<LottoPickerOption[]>(
    () => [
      { value: "all", label: "ทุกเดือน", shortLabel: "ทุกเดือน" },
      ...Array.from({ length: 12 }, (_, i) => i + 1).map((m) => ({
        value: String(m),
        label: getThaiMonthLong(m),
        shortLabel: getThaiMonthShort(m),
      })),
    ],
    []
  );

  const span = Math.max(maxVal - minVal, 1e-6);

  return (
    <section>
      <div className="double-rule flex flex-wrap items-center justify-between gap-2 pb-2">
        <h2 className="text-lg font-bold text-ink">ตารางความร้อนเลขท้าย 2 ตัว (00–99)</h2>
        <span className="font-mono text-xs text-ink-muted tabular-nums">
          {matrix.total_draws} งวด
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="โหมดตารางความร้อน"
          className="inline-flex rounded-[2px] border border-rule-strong bg-paper-alt p-0.5 text-xs"
        >
          {(
            [
              ["count", "ความถี่"],
              ["hot", "กำลังมา"],
              ["gap", "เว้นนาน"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id && monthFilter === "all"}
              onClick={() => {
                setMode(id);
                setMonthFilter("all");
              }}
              className={cn(
                "min-h-[34px] rounded-[2px] px-3 font-medium transition-colors",
                mode === id && monthFilter === "all"
                  ? "bg-ink text-paper"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <span>เฉพาะเดือน</span>
          <LottoPicker
            value={monthFilter === "all" ? "all" : String(monthFilter)}
            options={monthOptions}
            onChange={(v) => setMonthFilter(v === "all" ? "all" : Number(v))}
            title="เลือกเดือนที่ต้องการกรอง"
            ariaLabel="กรองสถิติเฉพาะเดือน"
            layout="grid"
            fullWidthOptionValue="all"
            className="min-w-[116px]"
          />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-10 border-t border-l border-rule-strong">
        {matrix.cells.map((cell) => {
          const val = valueForCell(cell);
          const ratio = (val - minVal) / span;
          const isSelected = selectedCell?.number === cell.number;
          return (
            <button
              key={cell.number}
              type="button"
              onClick={() => setSelectedCell(cell)}
              aria-label={`เลข ${cell.number} ค่า ${val}`}
              className={cn(
                "flex aspect-square min-h-[32px] flex-col items-center justify-center border-r border-b border-rule font-mono text-xs tabular-nums transition-opacity sm:text-sm",
                getHeatTone(ratio, monthFilter !== "all" ? "count" : mode),
                isSelected && "outline-2 outline-offset-[-2px] outline-ink"
              )}
            >
              <span>{cell.number}</span>
              <span className="hidden text-[9px] opacity-80 sm:inline">
                {monthFilter !== "all"
                  ? val
                  : mode === "gap"
                  ? cell.gap ?? "-"
                  : mode === "hot"
                  ? Math.round(cell.hot_score)
                  : cell.count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-ink-muted">
        <span>
          แตะช่องตัวเลขเพื่อดูประวัติ{" "}
          {monthFilter !== "all" ? `(กรองเฉพาะ${getThaiMonthLong(monthFilter)})` : ""}
        </span>
        <span className="font-mono tabular-nums">
          {mode === "gap" && monthFilter === "all" ? "เข้ม = เว้นนานสุด" : "เข้ม = ออกบ่อย/แรงสุด"}
        </span>
      </div>

      {selectedCell && (
        <div className="mt-4 border border-rule-strong bg-paper-alt p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-2">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-3xl font-bold text-stamp-red tabular-nums">
                {selectedCell.number}
              </span>
              <span className="text-sm text-ink">
                ออกแล้ว{" "}
                <strong className="font-mono tabular-nums">{selectedCell.count}</strong> ครั้ง
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCell(null)}
              className="text-xs font-medium text-ink-muted underline"
            >
              ซ่อน
            </button>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
            <div>
              <div className="text-ink-muted">ออกล่าสุด</div>
              <div className="font-mono font-semibold tabular-nums">
                {selectedCell.last_seen_date
                  ? formatThaiDateShort(selectedCell.last_seen_date)
                  : "-"}
              </div>
            </div>
            <div>
              <div className="text-ink-muted">เว้นมาแล้ว</div>
              <div className="font-mono font-semibold tabular-nums">
                {selectedCell.gap !== null ? `${selectedCell.gap} งวด` : "-"}
              </div>
            </div>
            <div>
              <div className="text-ink-muted">เฉลี่ยรอบออก</div>
              <div className="font-mono font-semibold tabular-nums">
                ~{selectedCell.mean_gap ?? "-"} งวด
              </div>
            </div>
          </div>

          <div className="mt-3">
            <div className="text-[11px] font-medium text-ink-muted">สถิติแยกตามเดือน (ม.ค.–ธ.ค.)</div>
            <div className="mt-1.5 grid grid-cols-6 gap-1 sm:grid-cols-12">
              {selectedCell.month_counts.map((cnt, idx) => (
                <div
                  key={idx}
                  className={cn(
                    "border border-rule px-1 py-1 text-center font-mono text-[10px] tabular-nums",
                    cnt > 0 ? "bg-paper text-ink font-semibold" : "bg-transparent text-ink-muted"
                  )}
                >
                  <div>{getThaiMonthShort(idx + 1)}</div>
                  <div className="text-xs">{cnt}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
