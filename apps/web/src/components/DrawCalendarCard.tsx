"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { fetchCalendar } from "@/lib/data";
import type { CalendarFile } from "@/lib/schemas";
import { formatThaiDateShort, getThaiMonthLong } from "@/lib/thai-date";

interface DrawCalendarCardProps {
  nextDrawDate: string;
  lastFinalDraw: string | null;
  generatedAt: string;
}

export function DrawCalendarCard({
  nextDrawDate,
  lastFinalDraw,
  generatedAt,
}: DrawCalendarCardProps) {
  const nextYear = Number(nextDrawDate.slice(0, 4));
  const years = nextYear === 2026 ? [2026] : [nextYear - 1, nextYear];
  const [selectedYear, setSelectedYear] = useState<number>(nextYear);
  const [calMap, setCalMap] = useState<Record<number, CalendarFile | null>>({});

  useEffect(() => {
    if (selectedYear in calMap) return;
    let active = true;
    fetchCalendar(selectedYear, generatedAt).then((cal) => {
      if (!active) return;
      setCalMap((prev) => ({ ...prev, [selectedYear]: cal }));
    });
    return () => {
      active = false;
    };
  }, [selectedYear, generatedAt, calMap]);

  const calendar = calMap[selectedYear] ?? null;

  const groupedByMonth = Array.from({ length: 12 }, (_, idx) => {
    const monthNum = idx + 1;
    const prefix = `${selectedYear}-${String(monthNum).padStart(2, "0")}-`;
    const draws = (calendar?.draws ?? []).filter((d) => d.draw_date.startsWith(prefix));
    return { monthNum, draws };
  });

  return (
    <section>
      <div className="double-rule flex flex-wrap items-center justify-between gap-2 pb-2">
        <h2 className="text-lg font-bold text-ink">ปฏิทินวันออกสลากทั้งปี</h2>
        <div
          role="tablist"
          aria-label="เลือกปีปฏิทิน"
          className="inline-flex rounded-[2px] border border-rule-strong bg-paper-alt p-0.5 text-xs"
        >
          {years.map((y) => (
            <button
              key={y}
              type="button"
              role="tab"
              aria-selected={selectedYear === y}
              onClick={() => setSelectedYear(y)}
              className={cn(
                "min-h-[34px] rounded-[2px] px-3 font-mono font-semibold tabular-nums transition-colors",
                selectedYear === y ? "bg-ink text-paper" : "text-ink-muted hover:text-ink"
              )}
            >
              พ.ศ. {y + 543}
            </button>
          ))}
        </div>
      </div>

      {!(selectedYear in calMap) ? (
        <div className="mt-3 space-y-2">
          <div className="print-skeleton h-12 w-full" />
          <div className="print-skeleton h-12 w-full" />
          <div className="print-skeleton h-12 w-full" />
        </div>
      ) : !calendar ? (
        <p className="mt-3 border border-rule bg-paper-alt p-4 text-xs text-ink-muted">
          ยังไม่มีข้อมูลปฏิทินสำหรับปี พ.ศ. {selectedYear + 543}
        </p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {groupedByMonth.map(({ monthNum, draws }) => (
              <div
                key={monthNum}
                className="border border-rule-strong bg-paper p-3"
              >
                <div className="border-b border-rule pb-1 text-xs font-bold text-ink">
                  {getThaiMonthLong(monthNum)} {selectedYear + 543}
                </div>
                <ul className="mt-2 space-y-1.5">
                  {draws.map((d) => {
                    const isNext = d.draw_date === nextDrawDate;
                    const isPast = lastFinalDraw !== null && d.draw_date <= lastFinalDraw;
                    return (
                      <li
                        key={d.draw_date}
                        className={cn(
                          "flex flex-wrap items-center justify-between gap-2 text-xs",
                          isPast && "text-ink-muted"
                        )}
                      >
                        <span
                          className={cn(
                            "font-mono font-semibold tabular-nums",
                            isNext && "text-stamp-red font-bold"
                          )}
                        >
                          {formatThaiDateShort(d.draw_date)}
                        </span>
                        <span className="flex flex-wrap items-center gap-1">
                          {isNext && (
                            <span className="stamp-badge text-[10px] leading-none">
                              งวดถัดไป
                            </span>
                          )}
                          {d.is_rescheduled && (
                            <span className="rounded-[2px] border border-stamp-red/70 px-1.5 py-0.5 text-[10px] font-medium text-stamp-red">
                              เลื่อนวัน
                            </span>
                          )}
                          {isPast && !isNext && (
                            <span className="text-[10px] text-ink-muted">ออกแล้ว</span>
                          )}
                        </span>
                        {d.reason && (
                          <span className="w-full text-[10px] text-ink-muted">{d.reason}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-ink-muted">
            หมายเหตุ: วันออกรางวัลอาจมีการเปลี่ยนแปลงตามประกาศสำนักงานสลากกินแบ่งรัฐบาล ระบบตรวจสอบงวดถัดไปให้อัตโนมัติในรอบอัปเดต
          </p>
        </>
      )}
    </section>
  );
}
