"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Search, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  analyzeDreamStory,
  SAMPLE_DREAM_STORIES,
  type DreamAnalysisResult,
} from "@/lib/dream-analyzer";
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

type DreamMode = "story" | "dictionary";

export function DreamInterpreter({ matrix }: DreamInterpreterProps) {
  const [mode, setMode] = useState<DreamMode>("story");
  const [story, setStory] = useState("");
  const [analysis, setAnalysis] = useState<DreamAnalysisResult | null>(null);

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

  const dictResults = useMemo(() => searchDreams(query, category), [query, category]);

  const handleAnalyze = (textOverride?: string) => {
    const target = textOverride ?? story;
    if (!target.trim()) return;
    if (textOverride !== undefined) setStory(textOverride);
    setAnalysis(analyzeDreamStory(target, cellMap));
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyEntry = (dream: DreamEntry) => {
    const text = `${dream.title}: เด่น ${dream.leadDigits.join("-")} | 2 ตัว ${dream.last2.join(
      " "
    )} | 3 ตัว ${dream.last3.join(" ")}`;
    void handleCopyText(dream.id, text);
  };

  const handleCopyAnalysis = (res: DreamAnalysisResult) => {
    const text = `ผลวิเคราะห์ฝัน (${res.tone}): เด่น ${res.leadDigits
      .map((d) => d.digit)
      .join("-")} | 2 ตัว ${res.last2.map((x) => x.number).join(" ")} | 3 ตัว ${res.last3
      .map((x) => x.number)
      .join(" ")}`;
    void handleCopyText("story-analysis", text);
  };

  return (
    <section className="space-y-4">
      <div className="double-rule flex flex-wrap items-center justify-between gap-2 pb-2">
        <h2 className="text-lg font-bold text-ink">ทำนายฝันวิเคราะห์</h2>
        <div
          role="tablist"
          aria-label="โหมดทำนายฝัน"
          className="inline-flex rounded-[2px] border border-rule-strong bg-paper-alt p-0.5 text-xs"
        >
          {(
            [
              ["story", "เล่าฝันให้วิเคราะห์"],
              ["dictionary", "พจนานุกรม (62)"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={cn(
                "min-h-[34px] rounded-[2px] px-2.5 font-semibold transition-colors",
                mode === id ? "bg-ink text-paper" : "text-ink-muted hover:text-ink"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "story" ? (
        <div className="space-y-4">
          <div className="border border-rule-strong bg-paper-alt p-3.5 space-y-3">
            <label htmlFor="dream-story-input" className="block text-xs font-semibold text-ink">
              เล่าความฝันของคุณเป็นประโยค (ระบบจะจับหลายสัญลักษณ์ + ตัวเลขในฝันมาผสมรวมกัน)
            </label>
            <textarea
              id="dream-story-input"
              rows={3}
              value={story}
              onChange={(e) => setStory(e.target.value)}
              placeholder="เช่น ฝันว่าขับรถหนีจระเข้ไปหน้าวัด แล้วเจองูใหญ่รัดขาก่อนเก็บทองได้ 3 เส้น..."
              className="w-full rounded-[2px] border border-rule-strong bg-paper p-3 text-sm leading-relaxed text-ink outline-none placeholder:text-ink-muted focus:border-ticket-green focus:outline-2 focus:outline-offset-[-1px] focus:outline-ticket-green"
            />

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-ink-muted">ลองตัวอย่าง:</span>
              {SAMPLE_DREAM_STORIES.map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleAnalyze(sample)}
                  className="rounded-[2px] border border-rule-strong bg-paper px-2 py-1 text-left text-ink hover:bg-paper-alt"
                >
                  ตัวอย่างที่ {idx + 1}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={!story.trim()}
                onClick={() => handleAnalyze()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[2px] bg-ticket-green px-4 text-sm font-bold text-ticket-green-ink disabled:opacity-40"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>วิเคราะห์ความฝัน</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStory("");
                  setAnalysis(null);
                }}
                className="min-h-[44px] rounded-[2px] border border-rule-strong bg-paper px-4 text-sm font-medium text-ink hover:bg-paper-alt"
              >
                ล้าง
              </button>
            </div>
          </div>

          {analysis &&
            (analysis.matchedSymbols.length === 0 && analysis.explicitNumbers.length === 0 ? (
              <div className="border border-rule-strong bg-paper-alt px-4 py-6 text-center">
                <p className="text-sm font-bold text-ink">
                  ยังไม่พบสัญลักษณ์หรือตัวเลขที่วิเคราะห์ได้ในเรื่องเล่านี้
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  ลองระบุคำสำคัญที่เป็นรูปธรรมมากขึ้น เช่น สัตว์ (งู, ช้าง, จระเข้), สิ่งของ (ทอง, รถ,
                  แหวน), เหตุการณ์ (ไฟไหม้, น้ำท่วม, ฟันหลุด) หรือตัวเลขที่เห็นในฝัน
                </p>
              </div>
            ) : (
              <article className="border-y-2 border-ink bg-paper py-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-rule pb-3">
                  <div>
                    <p className="text-[11px] font-medium text-ink-muted">
                      ผลวิเคราะห์จากเรื่องเล่า · อ้างอิงสถิติจริง {matrix.total_draws} งวด
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="stamp-badge text-xs">{analysis.tone}</span>
                      {analysis.matchedSymbols.length > 0 && (
                        <span className="text-xs text-ink-muted">
                          จับได้ {analysis.matchedSymbols.length} สัญลักษณ์
                        </span>
                      )}
                      {analysis.explicitNumbers.length > 0 && (
                        <span className="font-mono text-xs text-ink-muted tabular-nums">
                          · เลขในฝัน: {analysis.explicitNumbers.join(", ")}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyAnalysis(analysis)}
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-[2px] border border-rule-strong bg-paper-alt px-2.5 text-[11px] font-semibold text-ink hover:bg-paper"
                  >
                    {copiedId === "story-analysis" ? (
                      <Check className="h-3.5 w-3.5 text-ticket-green" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === "story-analysis" ? "คัดลอกแล้ว" : "คัดลอก"}</span>
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-ink">{analysis.summary}</p>

                {analysis.matchedSymbols.length > 0 && (
                  <div>
                    <h3 className="text-[11px] font-bold text-ink-muted">สัญลักษณ์ที่ตรวจพบ</h3>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {analysis.matchedSymbols.map((m) => (
                        <span
                          key={m.entry.id}
                          className="rounded-[2px] border border-rule-strong bg-paper-alt px-2 py-0.5 text-xs text-ink"
                        >
                          {m.matchedKeyword}{" "}
                          <span className="text-[10px] text-ink-muted">
                            ({m.entry.category})
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {analysis.leadDigits.length > 0 && (
                  <div>
                    <h3 className="text-[11px] font-bold text-ink-muted">เลขเด่นที่สังเคราะห์ได้</h3>
                    <div className="mt-1.5 grid grid-cols-3 gap-2">
                      {analysis.leadDigits.map((item) => (
                        <div
                          key={item.digit}
                          className="border border-stamp-red bg-paper-alt p-2.5 text-center"
                        >
                          <div className="font-mono text-2xl font-bold text-stamp-red tabular-nums">
                            {item.digit}
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-ink-muted">
                            {item.reasons.join(" + ")}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {analysis.last2.length > 0 && (
                  <div>
                    <h3 className="text-[11px] font-bold text-ink-muted">
                      เลขท้าย 2 ตัวที่สังเคราะห์ได้ (Top-6)
                    </h3>
                    <div className="mt-1.5 divide-y divide-rule border-t border-b border-rule">
                      {analysis.last2.map((item) => (
                        <div
                          key={item.number}
                          className="flex items-center justify-between gap-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="w-10 font-mono text-xl font-bold text-ink tabular-nums">
                              {item.number}
                            </span>
                            <span className="truncate text-[11px] text-ink-muted">
                              {item.reasons.join(" · ")}
                            </span>
                          </div>
                          {item.stat && (
                            <span className="shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
                              ออก {item.stat.count} · เว้น {item.stat.gap ?? "-"}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {analysis.last3.length > 0 && (
                  <div>
                    <h3 className="text-[11px] font-bold text-ink-muted">เลข 3 ตัวแนะนำ</h3>
                    <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {analysis.last3.map((item) => (
                        <div
                          key={item.number}
                          className="border border-rule-strong bg-paper-alt px-2.5 py-2 text-center"
                        >
                          <div className="font-mono text-lg font-bold tracking-wider text-ink tabular-nums">
                            {item.number}
                          </div>
                          <div className="truncate text-[10px] text-ink-muted">
                            {item.reasons.join(" · ")}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            ))}
        </div>
      ) : (
        <div className="space-y-4">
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

          {dictResults.length === 0 ? (
            <div className="border border-rule bg-paper-alt px-4 py-8 text-center">
              <p className="text-sm font-bold text-ink">ไม่พบคำทำนายสำหรับ &ldquo;{query}&rdquo;</p>
              <p className="mt-1 text-xs text-ink-muted">
                ลองพิมพ์คำสั้นลง หรือสลับไปแท็บ &ldquo;เล่าฝันให้วิเคราะห์&rdquo;
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {dictResults.map((dream) => (
                <article key={dream.id} className="border border-rule-strong bg-paper p-3.5">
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
                      onClick={() => handleCopyEntry(dream)}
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
        </div>
      )}

      <p className="border-t border-rule pt-2 text-[11px] text-ink-muted">
        หมายเหตุ: วิเคราะห์ในเบราว์เซอร์ของคุณ 100% (ฟรีและเป็นส่วนตัว ไม่ส่งเรื่องเล่าออกนอกเครื่อง) ตัวเลข &ldquo;ออก / เว้น&rdquo; ดึงจากสถิติสลากกินแบ่งรัฐบาลจริงย้อนหลัง 20 ปี
      </p>
    </section>
  );
}
