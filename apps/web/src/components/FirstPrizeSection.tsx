"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import type { BacktestMetric, PositionTop, TopItem } from "@/lib/schemas";

interface FirstPrizeSectionProps {
  sets: TopItem[];
  positional: PositionTop[];
  tier1to5Sets: TopItem[];
  tier1to5Positional: PositionTop[];
  tier1to5Backtest: BacktestMetric;
  onSelectSet: (item: TopItem, prizeLabel: string) => void;
}

export function FirstPrizeSection({
  sets,
  positional,
  tier1to5Sets,
  tier1to5Positional,
  tier1to5Backtest,
  onSelectSet,
}: FirstPrizeSectionProps) {
  const [mode, setMode] = useState<"sets" | "positional" | "tier1to5">("sets");

  const renderSetsList = (items: TopItem[], prizeLabel: string) => (
    <div className="divide-y divide-rule border-b border-rule">
      {items.map((item, idx) => (
        <button
          key={item.number}
          type="button"
          onClick={() => onSelectSet(item, prizeLabel)}
          className="flex min-h-[52px] w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-paper-alt"
        >
          <span className="w-5 font-mono text-xs font-semibold text-ink-muted tabular-nums">
            {idx + 1}.
          </span>
          <span className="font-mono text-2xl font-bold tracking-[0.14em] text-ink tabular-nums">
            {item.number}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex justify-end font-mono text-[11px] font-semibold text-ink tabular-nums">
              {item.score.toFixed(1)}
            </div>
            <div className="mt-1 h-2 w-full border border-rule bg-paper-alt">
              <div
                className="h-full bg-ticket-green"
                style={{ width: `${Math.min(100, Math.max(0, item.score))}%` }}
              />
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
        </button>
      ))}
    </div>
  );

  const renderPositionalTable = (posList: PositionTop[]) => (
    <div className="mt-3 overflow-x-auto border border-rule-strong">
      <table className="w-full min-w-[320px] border-collapse text-center">
        <thead>
          <tr className="border-b border-rule-strong bg-paper-alt text-[11px] font-semibold text-ink-muted">
            {posList.map((pos) => (
              <th
                key={pos.position}
                className="border-r border-rule px-1.5 py-2 last:border-r-0"
              >
                {pos.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2].map((rank) => (
            <tr key={rank} className="border-b border-rule last:border-b-0">
              {posList.map((pos) => {
                const entry = pos.digits[rank];
                return (
                  <td
                    key={`${pos.position}-${rank}`}
                    className="border-r border-rule px-1.5 py-2.5 last:border-r-0"
                  >
                    <div className="font-mono text-xl font-bold text-ink tabular-nums">
                      {entry?.digit ?? "-"}
                    </div>
                    <div className="font-mono text-[10px] text-ink-muted tabular-nums">
                      {entry ? entry.score.toFixed(0) : "-"}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const actualPct = (tier1to5Backtest.hit_rate * 100).toFixed(3);
  const basePct = (tier1to5Backtest.baseline_rate * 100).toFixed(3);

  return (
    <section className="mt-8">
      <div className="double-rule flex flex-wrap items-center justify-between gap-2 pb-2">
        <h2 className="text-lg font-bold text-ink">รางวัลเลข 6 หลัก</h2>
        <div
          role="tablist"
          aria-label="มุมมองรางวัลเลข 6 หลัก"
          className="inline-flex rounded-[2px] border border-rule-strong bg-paper-alt p-0.5 text-xs"
        >
          {(
            [
              ["sets", "5 ชุด (ที่ 1)"],
              ["positional", "รายหลัก (ที่ 1)"],
              ["tier1to5", "รวม 1–5"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={cn(
                "min-h-[34px] rounded-[2px] px-2.5 font-medium transition-colors sm:px-3",
                mode === id ? "bg-ink text-paper" : "text-ink-muted hover:text-ink"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "sets" && (
        <>
          {renderSetsList(sets, "รางวัลที่ 1 (6 หลัก)")}
          <p className="mt-2 text-[11px] text-ink-muted">
            หมายเหตุ: โอกาสถูกรางวัลที่ 1 ต่อ 1 ชุดตัวเลขคือ 1 ใน 1,000,000 ตัวเลขชุดนี้จัดอันดับจากความถี่และค่า EWMA รายหลักเท่านั้น
          </p>
        </>
      )}

      {mode === "positional" && (
        <>
          {renderPositionalTable(positional)}
          <p className="mt-2 text-[11px] text-ink-muted">
            แสดงเลขเด่น Top-3 ของแต่ละหลักจากสถิติรางวัลที่ 1 ย้อนหลัง 20 ปี
          </p>
        </>
      )}

      {mode === "tier1to5" && (
        <>
          {tier1to5Sets.length === 0 ? (
            <p className="border-b border-rule py-5 text-center text-xs text-ink-muted">
              ยังไม่มีข้อมูลรางวัลที่ 1–5 เพียงพอสำหรับการคำนวณ
            </p>
          ) : (
            <>
              <p className="mt-2.5 text-xs text-ink-muted">
                วิเคราะห์รวมทั้ง 168 รางวัลต่องวด (ที่ 1, ข้างเคียง และรางวัลที่ 2–5) เพื่อดูแนวโน้มเลขเด่นร่วมกัน
              </p>
              {renderSetsList(tier1to5Sets, "รวมรางวัลที่ 1–5 (168 รางวัล/งวด)")}
              <h3 className="mt-4 text-xs font-bold text-ink-muted">
                เลขเด่นรายหลัก (รวม 168 รางวัล/งวด)
              </h3>
              {renderPositionalTable(tier1to5Positional)}
              <p className="mt-2 font-mono text-[11px] text-ink-muted tabular-nums">
                ทดสอบย้อนหลัง {tier1to5Backtest.draws_evaluated} งวด: Top-5 ถูก{" "}
                {tier1to5Backtest.hits_top5} ครั้ง ({actualPct}%) · ค่าสุ่มคาดหวัง{" "}
                {basePct}% (168 รางวัล/งวด)
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
