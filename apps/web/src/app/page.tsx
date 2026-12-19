"use client";

import { useEffect, useState } from "react";
import { FirstPrizeSection } from "@/components/FirstPrizeSection";
import { NewspaperResultCard } from "@/components/NewspaperResultCard";
import { PrizeRecommendationSection } from "@/components/PrizeRecommendationSection";
import { ScoreDetailSheet } from "@/components/ScoreDetailSheet";
import { fetchIndex, fetchLatest, fetchPrediction, fetchSources } from "@/lib/data";
import type { LatestPayload, PredictionRecord, TopItem } from "@/lib/schemas";
import { formatThaiDateLong, getCountdownLabel } from "@/lib/thai-date";

interface SelectedDetail {
  item: TopItem;
  prizeLabel: string;
}

export default function HomePage() {
  const [latest, setLatest] = useState<LatestPayload | null>(null);
  const [prediction, setPrediction] = useState<PredictionRecord | null>(null);
  const [sourceNameMap, setSourceNameMap] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedDetail | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const idx = await fetchIndex();
        const [lat, pred, srcs] = await Promise.all([
          fetchLatest(idx.generated_at),
          fetchPrediction(idx.latest_prediction_date, idx.generated_at),
          fetchSources(idx.generated_at).catch(() => []),
        ]);
        if (!active) return;
        setLatest(lat);
        setPrediction(pred);
        const map: Record<string, string> = {};
        for (const s of srcs) map[s.id] = s.name;
        setSourceNameMap(map);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="border border-stamp-red bg-paper-alt p-4 text-sm text-stamp-red">
        ไม่สามารถโหลดข้อมูลได้: {error}
      </div>
    );
  }

  if (!latest || !prediction) {
    return (
      <div className="space-y-4" aria-label="กำลังโหลดข้อมูล">
        <div className="print-skeleton h-48 w-full" />
        <div className="print-skeleton h-10 w-2/3" />
        <div className="print-skeleton h-12 w-full" />
        <div className="print-skeleton h-12 w-full" />
        <div className="print-skeleton h-12 w-full" />
      </div>
    );
  }

  const nextReason = latest.next_draw.reason;

  return (
    <div>
      <NewspaperResultCard
        draw={latest.draw}
        generatedAt={latest.generated_at}
        totalDraws={latest.total_draws}
      />

      <div className="mt-6 border border-rule-strong bg-paper-alt px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-ink-muted">วิเคราะห์งวดถัดไป</p>
            <p className="text-base font-bold text-ink">
              {formatThaiDateLong(prediction.draw_date)}
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-stamp-red tabular-nums">
            {getCountdownLabel(prediction.draw_date)}
          </span>
        </div>
        {nextReason && (
          <p className="mt-1 text-xs text-ink-muted">หมายเหตุวันออกรางวัล: {nextReason}</p>
        )}
        <p className="mt-2 border-t border-rule pt-2 text-[11px] text-ink-muted">
          น้ำหนักคะแนน: สถิติทางการ {Math.round(prediction.weights.stats * 100)}% · ฉันทามติสำนัก{" "}
          {Math.round(prediction.weights.consensus * 100)}% · รุ่นโมเดล {prediction.model_version}
        </p>
      </div>

      <PrizeRecommendationSection
        title="เลขท้าย 2 ตัว"
        subtitle="Top-5 แนะนำ"
        items={prediction.prizes.last2}
        backtest={prediction.backtest.last2}
        onSelect={(item) => setSelected({ item, prizeLabel: "เลขท้าย 2 ตัว" })}
      />

      <PrizeRecommendationSection
        title="เลขท้าย 3 ตัว"
        subtitle="Top-5 แนะนำ"
        items={prediction.prizes.last3}
        backtest={prediction.backtest.last3}
        onSelect={(item) => setSelected({ item, prizeLabel: "เลขท้าย 3 ตัว" })}
      />

      <PrizeRecommendationSection
        title="เลขหน้า 3 ตัว"
        subtitle="Top-5 แนะนำ (ตั้งแต่ ก.ย. 58)"
        items={prediction.prizes.front3}
        backtest={prediction.backtest.front3}
        onSelect={(item) => setSelected({ item, prizeLabel: "เลขหน้า 3 ตัว" })}
      />

      <FirstPrizeSection
        sets={prediction.prizes.first6}
        positional={prediction.prizes.first6_positional}
        tier1to5Sets={prediction.prizes.tier1to5}
        tier1to5Positional={prediction.prizes.tier1to5_positional}
        tier1to5Backtest={prediction.backtest.tier1to5}
        onSelectSet={(item, prizeLabel) => setSelected({ item, prizeLabel })}
      />

      <div className="mt-8 border-t border-b border-rule py-3 text-[11px] leading-relaxed text-ink-muted">
        <strong className="text-ink">ข้อจำกัดความรับผิดชอบ:</strong> การออกรางวัลสลากกินแบ่งรัฐบาลแต่ละงวดเป็นเหตุการณ์สุ่มอิสระ
        สถิติย้อนหลังไม่ได้เพิ่มโอกาสถูกรางวัลจริง คะแนนที่แสดงเป็นเพียงตัวชี้วัดสัญญาณทางสถิติและฉันทามติเพื่อการศึกษาเท่านั้น
      </div>

      <ScoreDetailSheet
        item={selected?.item ?? null}
        prizeLabel={selected?.prizeLabel ?? ""}
        sourceNameMap={sourceNameMap}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}
