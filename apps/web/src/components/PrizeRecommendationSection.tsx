import type { BacktestMetric, TopItem } from "@/lib/schemas";
import { ChevronRight } from "lucide-react";

interface PrizeRecommendationSectionProps {
  title: string;
  subtitle: string;
  items: TopItem[];
  backtest: BacktestMetric;
  onSelect: (item: TopItem) => void;
}

export function PrizeRecommendationSection({
  title,
  subtitle,
  items,
  backtest,
  onSelect,
}: PrizeRecommendationSectionProps) {
  const actualPct = (backtest.hit_rate * 100).toFixed(1);
  const basePct = (backtest.baseline_rate * 100).toFixed(1);

  return (
    <section className="mt-7">
      <div className="double-rule flex items-baseline justify-between gap-2 pb-1.5">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        <span className="text-xs text-ink-muted">{subtitle}</span>
      </div>

      <div className="divide-y divide-rule border-b border-rule">
        {items.map((item, idx) => (
          <button
            key={item.number}
            type="button"
            onClick={() => onSelect(item)}
            className="flex min-h-[52px] w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-paper-alt focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ticket-green"
          >
            <span className="w-5 font-mono text-xs font-semibold text-ink-muted tabular-nums">
              {idx + 1}.
            </span>
            <span className="w-16 font-mono text-2xl font-bold tracking-wider text-ink tabular-nums">
              {item.number}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                <span className="truncate">
                  {item.gap === null
                    ? "ไม่เคยออกในฐานข้อมูล"
                    : item.gap === 0
                    ? "ออกงวดล่าสุด"
                    : `เว้น ${item.gap} งวด`}
                  {item.sources.length > 0 ? ` · ${item.sources.length} สำนัก` : ""}
                </span>
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {item.score.toFixed(1)}
                </span>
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

      <p className="mt-2 font-mono text-[11px] text-ink-muted tabular-nums">
        ทดสอบย้อนหลัง {backtest.draws_evaluated} งวด: Top-5 ถูก {backtest.hits_top5} ครั้ง ({actualPct}%) · ค่าสุ่มคาดหวัง {basePct}%
      </p>
    </section>
  );
}
