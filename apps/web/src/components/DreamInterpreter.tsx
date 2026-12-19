"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  DREAM_CATEGORIES,
  POPULAR_DREAM_KEYWORDS,
  searchDreams,
  type DreamCategory,
  type DreamEntry,
} from "@/lib/dreams";
import type { Last2Matrix, MatrixCell } from "@/lib/schemas";

interface DreamInterpreterProps {
  matrix: Last2Matrix;
}

export function DreamInterpreter({ matrix }: DreamInterpreterProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<DreamCategory | "ทั้งหมด">("ทั้งหมด");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const cellMap = useMemo(() => {
    const map: Record<string, MatrixCell> = {};
    for (const c of matrix.cells) {
      map[c.number] = c;
    }
    return map;
  }, [matrix]);

  const results = useMemo(() => searchDreams(query, category), [query, category]);

  const handleCopy = async (dream: DreamEntry) => {
    const text = `${dream.title}: เด่น ${dream.leadDigits.join("-")} | 2 ตัว ${dream.last2.join(" ")} | 3 ตัว ${dream.last3.join(" ")}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(dream.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section className="space-y-4">
      <div className="double-rule flex flex-wrap items-baseline justify-between gap-2 pb-1.5">
        <h2 className="text-lg font-bold text-ink">พจนานุกรมทำนายฝัน</h2>
        <span className="font-mono text-xs text-ink-muted tabular-nums">
          {results.length} คำทำนาย · อ้างอิงสถิติ {matrix.total_draws} งวด
        </span>
      </div>

      <div className="border border-rule-strong bg-paper-alt p-3 space-y-3">
        <div className="flex items-center gap-2 rounded-[2px] border border-rule-strong bg-paper px-3">
          <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="พิมพ์สิ่งที่ฝัน เช่น งู, ฟันหลุด, ทอง, รถหาย..."
            aria-label="ค้นหาคำทำนายฝัน"
            className="min-h-[44px] w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="ล้างคำค้นหา"
              className="inline-flex h-8 w-8 items-center justify-center text-ink-muted hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(["ทั้งหมด", ...DREAM_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                "min-h-[34px] rounded-[2px] border px-2.5 text-xs font-medium transition-colors",
                category === cat
                  ? "border-ink bg-ink text-paper font-semibold"
                  : "border-rule bg-paper text-ink-muted hover:border-rule-strong hover:text-ink"
              )}
            >
              {cat}
            </button>
          ))}
        </div>

        {!query && category === "ทั้งหมด" && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-rule pt-2.5 text-[11px]">
            <span className="text-ink-muted">ค้นหายอดนิยม:</span>
            {POPULAR_DREAM_KEYWORDS.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => setQuery(kw)}
                className="rounded-[2px] border border-rule-strong bg-paper px-2 py-0.5 text-ink hover:bg-paper-alt"
              >
                {kw}
              </button>
            ))}
          </div>
        )}
      </div>

      {results.length === 0 ? (
        <div className="border border-rule bg-paper-alt px-4 py-8 text-center">
          <p className="text-sm font-bold text-ink">ไม่พบคำทำนายสำหรับ &ldquo;{query}&rdquo;</p>
          <p className="mt-1 text-xs text-ink-muted">
            ลองพิมพ์คำสั้นลง เช่น งู, ทอง, น้ำ, รถ, พระ หรือเลือกดูตามหมวดหมู่ด้านบน
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {results.map((dream) => (
            <article
              key={dream.id}
              className="border border-rule-strong bg-paper p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-ink">{dream.title}</h3>
                    <span className="rounded-[2px] border border-rule px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                      {dream.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {dream.meaning}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(dream)}
                  aria-label={`คัดลอกเลขทำนาย${dream.title}`}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-[2px] border border-rule-strong bg-paper-alt px-2.5 text-[11px] font-semibold text-ink hover:bg-paper"
                >
                  {copiedId === dream.id ? (
                    <Check className="h-3.5 w-3.5 text-ticket-green" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedId === dream.id ? "คัดลอกแล้ว" : "คัดลอก"}</span>
                </button>
              </div>

              <div className="mt-3 border-t border-rule pt-2.5 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="w-16 shrink-0 text-ink-muted">เลขเด่น</span>
                  <div className="flex flex-wrap gap-1.5">
                    {dream.leadDigits.map((d) => (
                      <span
                        key={d}
                        className="rounded-[2px] border border-stamp-red px-2 py-0.5 font-mono text-sm font-bold text-stamp-red tabular-nums"
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-start gap-2 text-xs">
                  <span className="mt-1 w-16 shrink-0 text-ink-muted">ท้าย 2 ตัว</span>
                  <div className="flex flex-1 flex-wrap gap-1.5">
                    {dream.last2.map((num) => {
                      const stat = cellMap[num];
                      return (
                        <div
                          key={num}
                          className="rounded-[2px] border border-rule-strong bg-paper-alt px-2 py-1"
                        >
                          <div className="font-mono text-sm font-bold text-ink tabular-nums">
                            {num}
                          </div>
                          {stat && (
                            <div className="font-mono text-[9px] text-ink-muted tabular-nums">
                              ออก {stat.count} · เว้น {stat.gap ?? "-"}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="w-16 shrink-0 text-ink-muted">เลข 3 ตัว</span>
                  <div className="flex flex-wrap gap-1.5 font-mono text-sm font-bold text-ink tabular-nums">
                    {dream.last3.map((n) => (
                      <span
                        key={n}
                        className="rounded-[2px] border border-rule bg-paper px-2 py-0.5"
                      >
                        {n}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <p className="border-t border-rule pt-2 text-[11px] text-ink-muted">
        หมายเหตุ: คำทำนายฝันเป็นความเชื่อตามตำราไทยโบราณเพื่อความบันเทิงเท่านั้น ส่วนตัวเลข &ldquo;ออก / เว้น&rdquo; ดึงจากสถิติผลสลากกินแบ่งรัฐบาลจริงย้อนหลัง 20 ปี
      </p>
    </section>
  );
}
