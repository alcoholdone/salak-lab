"use client";

import { useEffect, useMemo, useState } from "react";
import { BacktestDashboard } from "@/components/BacktestDashboard";
import { DrawCalendarCard } from "@/components/DrawCalendarCard";
import { DreamInterpreter } from "@/components/DreamInterpreter";
import { Heatmap100 } from "@/components/Heatmap100";
import { LottoPicker, type LottoPickerOption } from "@/components/LottoPicker";
import { MonteCarloSimulator } from "@/components/MonteCarloSimulator";
import { ThaiWheelGenerator } from "@/components/ThaiWheelGenerator";
import { cn } from "@/lib/cn";
import {
  fetchDetailedBacktest,
  fetchDrawsByYear,
  fetchIndex,
  fetchLast2Matrix,
} from "@/lib/data";
import type { DataIndex, DetailedBacktest, DrawRecord, Last2Matrix } from "@/lib/schemas";
import { formatThaiDateShort } from "@/lib/thai-date";

type StatsTab = "heatmap" | "calendar" | "backtest" | "tools";
type ToolSubTab = "dream" | "wheel" | "sim";

export default function StatsPage() {
  const [tab, setTab] = useState<StatsTab>("heatmap");
  const [toolTab, setToolTab] = useState<ToolSubTab>("dream");
  const [index, setIndex] = useState<DataIndex | null>(null);
  const [matrix, setMatrix] = useState<Last2Matrix | null>(null);
  const [detailedBt, setDetailedBt] = useState<DetailedBacktest | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [loadedYear, setLoadedYear] = useState<number | null>(null);
  const [yearDraws, setYearDraws] = useState<DrawRecord[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const idx = await fetchIndex();
        const [mat, bt] = await Promise.all([
          fetchLast2Matrix(idx.generated_at),
          fetchDetailedBacktest(idx.generated_at),
        ]);
        if (!active) return;
        setIndex(idx);
        setMatrix(mat);
        setDetailedBt(bt);
        const latestYear = idx.available_years[idx.available_years.length - 1] ?? null;
        setSelectedYear(latestYear);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "โหลดสถิติไม่สำเร็จ");
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedYear || !index) return;
    let active = true;
    const yearToLoad = selectedYear;
    fetchDrawsByYear(yearToLoad, index.generated_at)
      .then((draws) => {
        if (!active) return;
        setYearDraws([...draws].reverse());
        setLoadedYear(yearToLoad);
      })
      .catch(() => {
        if (!active) return;
        setYearDraws([]);
        setLoadedYear(yearToLoad);
      });
    return () => {
      active = false;
    };
  }, [selectedYear, index]);

  const loadingYear = selectedYear !== null && loadedYear !== selectedYear;

  const yearOptions = useMemo<LottoPickerOption[]>(() => {
    if (!index) return [];
    return [...index.available_years].reverse().map((y) => ({
      value: String(y),
      label: `พ.ศ. ${y + 543}`,
      sublabel: `ค.ศ. ${y}`,
      searchText: `${y} ${y + 543}`,
    }));
  }, [index]);

  const filteredDraws = useMemo(() => {
    const q = search.trim();
    if (!q) return yearDraws;
    return yearDraws.filter(
      (d) =>
        d.first.includes(q) ||
        d.last2.includes(q) ||
        d.last3.some((n) => n.includes(q)) ||
        d.front3.some((n) => n.includes(q)) ||
        d.draw_date.includes(q)
    );
  }, [yearDraws, search]);

  if (error) {
    return (
      <div className="border border-stamp-red bg-paper-alt p-4 text-sm text-stamp-red">
        {error}
      </div>
    );
  }

  if (!index || !matrix) {
    return (
      <div className="space-y-4">
        <div className="print-skeleton h-8 w-1/2" />
        <div className="print-skeleton h-80 w-full" />
        <div className="print-skeleton h-40 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-rule pb-3">
        <h1 className="text-2xl font-bold text-ink">สถิติ &amp; เครื่องมือวิเคราะห์</h1>
        <p className="mt-1 text-xs text-ink-muted">
          ครอบคลุมปี พ.ศ. {(index.available_years[0] ?? 2006) + 543}–
          {(index.available_years[index.available_years.length - 1] ?? 2026) + 543} รวม{" "}
          {index.total_draws.toLocaleString("th-TH")} งวด
        </p>

        <div
          role="tablist"
          aria-label="หมวดหมู่สถิติ"
          className="mt-3 grid grid-cols-4 rounded-[2px] border border-rule-strong bg-paper-alt p-0.5 text-xs"
        >
          {(
            [
              ["heatmap", "ความร้อน"],
              ["calendar", "ปฏิทิน"],
              ["backtest", "Backtest"],
              ["tools", "เครื่องมือ"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                "min-h-[38px] rounded-[2px] px-1 font-semibold transition-colors",
                tab === id ? "bg-ink text-paper" : "text-ink-muted hover:text-ink"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {tab === "calendar" && (
        <DrawCalendarCard
          nextDrawDate={index.next_draw}
          lastFinalDraw={index.last_final_draw}
          generatedAt={index.generated_at}
        />
      )}

      {tab === "backtest" && (
        detailedBt ? (
          <BacktestDashboard data={detailedBt} />
        ) : (
          <p className="border border-rule bg-paper-alt p-4 text-xs text-ink-muted">
            ยังไม่มีข้อมูลผลทดสอบแยกสัญญาณ
          </p>
        )
      )}

      {tab === "tools" && (
        <div className="space-y-5">
          <div
            role="tablist"
            aria-label="เลือกเครื่องมือ"
            className="grid grid-cols-3 gap-1.5"
          >
            {(
              [
                ["dream", "ทำนายฝัน"],
                ["wheel", "จัดชุดเลข"],
                ["sim", "จำลองซื้อ"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={toolTab === id}
                onClick={() => setToolTab(id)}
                className={cn(
                  "min-h-[40px] rounded-[2px] border text-xs font-semibold transition-colors",
                  toolTab === id
                    ? "border-stamp-red bg-stamp-red text-paper"
                    : "border-rule-strong bg-paper text-ink-muted hover:bg-paper-alt hover:text-ink"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {toolTab === "dream" && <DreamInterpreter matrix={matrix} />}
          {toolTab === "wheel" && <ThaiWheelGenerator />}
          {toolTab === "sim" && <MonteCarloSimulator />}
        </div>
      )}

      {tab === "heatmap" && (
        <div className="space-y-8">
          <Heatmap100 matrix={matrix} />

          <section>
        <div className="double-rule flex flex-wrap items-center justify-between gap-2 pb-2">
          <h2 className="text-lg font-bold text-ink">ตารางผลรางวัลย้อนหลัง</h2>
          <div className="flex items-center gap-2">
            <LottoPicker
              value={String(selectedYear ?? "")}
              options={yearOptions}
              onChange={(v) => setSelectedYear(Number(v))}
              title="เลือกปี พ.ศ."
              ariaLabel="เลือกปีที่ต้องการดูผลย้อนหลัง"
              searchable
              searchPlaceholder="พิมพ์ปี พ.ศ. หรือ ค.ศ..."
              className="min-w-[120px]"
            />
            <input
              type="search"
              inputMode="numeric"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาเลข..."
              aria-label="ค้นหาเลขรางวัล"
              className="min-h-[38px] w-28 rounded-[2px] border border-rule-strong bg-paper px-2.5 font-mono text-xs text-ink placeholder:font-sans placeholder:text-ink-muted sm:w-36"
            />
          </div>
        </div>

        <div className="mt-2 overflow-x-auto border border-rule-strong">
          <table className="w-full min-w-[440px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-rule-strong bg-paper-alt text-ink-muted">
                <th className="px-2.5 py-2 font-semibold">งวด</th>
                <th className="px-2.5 py-2 font-semibold">รางวัลที่ 1</th>
                <th className="px-2.5 py-2 font-semibold">หน้า 3 ตัว</th>
                <th className="px-2.5 py-2 font-semibold">ท้าย 3 ตัว</th>
                <th className="px-2.5 py-2 text-right font-semibold">ท้าย 2 ตัว</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule font-mono tabular-nums">
              {loadingYear ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center font-sans text-ink-muted">
                    กำลังโหลดข้อมูลปี พ.ศ. {selectedYear ? selectedYear + 543 : ""}...
                  </td>
                </tr>
              ) : filteredDraws.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center font-sans text-ink-muted">
                    ไม่พบงวดที่ตรงกับคำค้นหา
                  </td>
                </tr>
              ) : (
                filteredDraws.map((d) => (
                  <tr key={d.draw_date} className="hover:bg-paper-alt/60">
                    <td className="whitespace-nowrap px-2.5 py-2 font-sans text-ink">
                      {formatThaiDateShort(d.draw_date)}
                    </td>
                    <td className="px-2.5 py-2 font-bold tracking-wider text-stamp-red">
                      {d.first}
                    </td>
                    <td className="px-2.5 py-2 text-ink">
                      {d.front3.length > 0 ? d.front3.join(" · ") : "-"}
                    </td>
                    <td className="px-2.5 py-2 text-ink">{d.last3.join(" · ")}</td>
                    <td className="px-2.5 py-2 text-right text-sm font-bold text-ink">
                      {d.last2}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-ink-muted">
          หมายเหตุ: ก่อนงวด 1 ก.ย. 2558 สลากกินแบ่งรัฐบาลยังไม่มีรางวัลเลขหน้า 3 ตัว (มีเฉพาะเลขท้าย 3 ตัว 4 รางวัล)
        </p>
          </section>
        </div>
      )}
    </div>
  );
}
