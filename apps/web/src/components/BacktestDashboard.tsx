"use client";

import type { DetailedBacktest } from "@/lib/schemas";

interface BacktestDashboardProps {
  data: DetailedBacktest;
}

export function BacktestDashboard({ data }: BacktestDashboardProps) {
  const maxSignalRate = Math.max(
    data.baseline_rate * 1.8,
    ...data.signals.map((s) => s.hit_rate),
    0.08
  );
  const baselinePctPos = Math.min(100, (data.baseline_rate / maxSignalRate) * 100);
  const maxYearRate = Math.max(0.12, ...data.by_year.map((y) => y.hit_rate));

  return (
    <div className="space-y-8">
      <section>
        <div className="double-rule flex flex-wrap items-baseline justify-between gap-2 pb-1.5">
          <h2 className="text-lg font-bold text-ink">เทียบความแม่นแยกตามสัญญาณ (เลขท้าย 2 ตัว)</h2>
          <span className="font-mono text-xs text-ink-muted tabular-nums">
            {data.draws_evaluated} งวดล่าสุด
          </span>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-ink-muted">
          วิธีทดสอบ: <strong>Walk-forward</strong> แต่ละงวดใช้เฉพาะข้อมูลอดีตที่ออกก่อนหน้านั้นเท่านั้น (ไม่แอบดูอนาคต)
          เส้นประสีแดงคืออัตราถูกโดยสุ่มของ Top-5 ={" "}
          <strong className="font-mono text-stamp-red tabular-nums">
            {(data.baseline_rate * 100).toFixed(1)}%
          </strong>
        </p>

        <div className="mt-3 divide-y divide-rule border-t border-b border-rule">
          {data.signals.map((sig) => {
            const pct = sig.hit_rate * 100;
            const barWidth = Math.min(100, (sig.hit_rate / maxSignalRate) * 100);
            const beatsBase = sig.hit_rate > sig.baseline_rate;
            const isCombined = sig.id === "combined";
            return (
              <div
                key={sig.id}
                className={
                  isCombined
                    ? "bg-paper-alt px-2 py-3"
                    : "px-2 py-2.5"
                }
              >
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className={isCombined ? "font-bold text-ink" : "font-medium text-ink"}>
                    {sig.label}
                  </span>
                  <span className="shrink-0 font-mono tabular-nums">
                    <span className={beatsBase ? "font-bold text-ticket-green" : "font-semibold text-ink"}>
                      {pct.toFixed(2)}%
                    </span>
                    <span className="ml-1.5 text-[11px] text-ink-muted">
                      ({sig.hits_top5}/{sig.draws_evaluated})
                    </span>
                  </span>
                </div>
                <div className="relative mt-1.5 h-3 w-full border border-rule bg-paper">
                  <div
                    className={
                      isCombined
                        ? "h-full bg-ink"
                        : beatsBase
                        ? "h-full bg-ticket-green"
                        : "h-full bg-ink-muted/60"
                    }
                    style={{ width: `${barWidth}%` }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-[-3px] bottom-[-3px] w-[2px] bg-stamp-red"
                    style={{ left: `${baselinePctPos}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <p className="mt-2 text-[11px] text-ink-muted">
          ความหมาย: หากแท่งสัญญาณแกว่งรอบเส้นสีแดง (5.0%) แสดงว่าผลลัพธ์ยังสอดคล้องกับการสุ่มอิสระ — แอปแสดงตามข้อมูลจริงไม่ตกแต่งตัวเลข
        </p>
      </section>

      <section>
        <div className="double-rule flex items-baseline justify-between pb-1.5">
          <h2 className="text-lg font-bold text-ink">ผลทดสอบรายปี (รวมทุกสัญญาณ)</h2>
          <span className="text-xs text-ink-muted">Top-5 เลขท้าย 2 ตัว</span>
        </div>

        <div className="mt-3 overflow-x-auto border border-rule-strong">
          <table className="w-full min-w-[340px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-rule-strong bg-paper-alt text-ink-muted">
                <th className="px-2.5 py-2 font-semibold">ปี พ.ศ.</th>
                <th className="px-2.5 py-2 text-right font-semibold">ถูก / งวด</th>
                <th className="px-2.5 py-2 font-semibold">กราฟ</th>
                <th className="px-2.5 py-2 text-right font-semibold">อัตรา</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule font-mono tabular-nums">
              {data.by_year.map((row) => {
                const widthPct = Math.min(100, (row.hit_rate / maxYearRate) * 100);
                return (
                  <tr key={row.year}>
                    <td className="px-2.5 py-2 font-semibold text-ink">
                      {row.year + 543}
                    </td>
                    <td className="px-2.5 py-2 text-right text-ink-muted">
                      {row.hits_top5}/{row.draws_evaluated}
                    </td>
                    <td className="w-1/2 px-2.5 py-2">
                      <div className="h-2.5 w-full border border-rule bg-paper-alt">
                        <div
                          className={row.hits_top5 > 0 ? "h-full bg-ticket-green" : "h-full bg-transparent"}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-right font-bold text-ink">
                      {(row.hit_rate * 100).toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
