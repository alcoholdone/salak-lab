"use client";

import { useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { fetchIndex, fetchPrediction, fetchSources, fetchTipsForDraw } from "@/lib/data";
import type { PredictionRecord, SourceEntry, TipDoc } from "@/lib/schemas";
import { formatThaiDateLong, formatUpdatedTime } from "@/lib/thai-date";

const METHOD_BADGE: Record<string, { label: string; className: string }> = {
  gemini: {
    label: "Gemini AI",
    className: "border-ticket-green text-ticket-green",
  },
  "rss-regex": {
    label: "RSS อัตโนมัติ",
    className: "border-rule-strong text-ink",
  },
  manual: {
    label: "กรอกมือ",
    className: "border-rule text-ink-muted",
  },
};

export default function SourcesPage() {
  const [sources, setSources] = useState<SourceEntry[]>([]);
  const [tips, setTips] = useState<TipDoc | null>(null);
  const [prediction, setPrediction] = useState<PredictionRecord | null>(null);
  const [statsWeightPct, setStatsWeightPct] = useState<number>(70);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const idx = await fetchIndex();
        const [srcs, pred, tipDoc] = await Promise.all([
          fetchSources(idx.generated_at),
          fetchPrediction(idx.latest_prediction_date, idx.generated_at),
          fetchTipsForDraw(idx.latest_prediction_date, idx.generated_at),
        ]);
        if (!active) return;
        setSources(srcs);
        setPrediction(pred);
        setTips(tipDoc);
        setStatsWeightPct(Math.round(pred.weights.stats * 100));
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "โหลดข้อมูลสำนักไม่สำเร็จ");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const reweightedLast2 = useMemo(() => {
    if (!prediction) return [];
    const ws = statsWeightPct / 100;
    const wc = 1 - ws;
    return [...prediction.prizes.last2]
      .map((item) => ({
        ...item,
        previewScore: Number((item.stats_score * ws + item.consensus_score * wc).toFixed(1)),
      }))
      .sort((a, b) => b.previewScore - a.previewScore);
  }, [prediction, statsWeightPct]);

  if (error) {
    return (
      <div className="border border-stamp-red bg-paper-alt p-4 text-sm text-stamp-red">
        {error}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="print-skeleton h-8 w-1/2" />
        <div className="print-skeleton h-40 w-full" />
        <div className="print-skeleton h-40 w-full" />
      </div>
    );
  }

  const hasDemo = sources.some((s) => s.is_demo) || tips?.sources.some((s) => s.is_demo);

  return (
    <div className="space-y-8">
      <header className="border-b border-rule pb-3">
        <h1 className="text-2xl font-bold text-ink">สำนักแนวทาง &amp; น้ำหนักคะแนน</h1>
        <p className="mt-1 text-xs text-ink-muted">
          รวบรวมอัตโนมัติจากข่าว RSS และไฟล์{" "}
          <code className="font-mono">sources/manual/YYYY-MM-DD.yaml</code> พร้อมติดตาม Hit Rate ย้อนหลัง
        </p>
      </header>

      {hasDemo && (
        <div className="border border-stamp-red bg-paper-alt px-3.5 py-2.5 text-xs text-ink">
          <strong className="text-stamp-red">ข้อมูลสาธิต (MVP):</strong> รายชื่อและตัวเลขสำนักด้านล่างเป็นตัวอย่างสำหรับทดสอบโครงสร้างระบบ
          แทนที่ด้วยข้อมูลจริงจากข่าวหรือเพจผ่าน PR ในโฟลเดอร์{" "}
          <code className="font-mono">sources/manual/</code>
        </div>
      )}

      {prediction && (
        <section className="border border-rule-strong bg-paper-alt p-4">
          <h2 className="text-base font-bold text-ink">จำลองปรับน้ำหนักคะแนน (เลขท้าย 2 ตัว)</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            เลื่อนแถบเพื่อดูว่าคะแนน Top-5 เปลี่ยนอย่างไรระหว่างสถิติทางการกับฉันทามติสำนัก
          </p>

          <div className="mt-4">
            <div className="flex justify-between font-mono text-xs font-semibold tabular-nums">
              <span>สถิติทางการ {statsWeightPct}%</span>
              <span>ฉันทามติสำนัก {100 - statsWeightPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={statsWeightPct}
              aria-label="สัดส่วนน้ำหนักสถิติทางการ"
              onChange={(e) => setStatsWeightPct(Number(e.target.value))}
              className="lotto-range mt-2 h-8 w-full cursor-pointer"
            />
          </div>

          <div className="mt-3 divide-y divide-rule border-t border-rule">
            {reweightedLast2.map((item, idx) => (
              <div key={item.number} className="flex items-center gap-3 py-2 text-xs">
                <span className="w-4 font-mono text-ink-muted tabular-nums">{idx + 1}.</span>
                <span className="w-10 font-mono text-lg font-bold text-ink tabular-nums">
                  {item.number}
                </span>
                <div className="h-2 flex-1 border border-rule bg-paper">
                  <div
                    className="h-full bg-ticket-green"
                    style={{ width: `${Math.min(100, Math.max(0, item.previewScore))}%` }}
                  />
                </div>
                <span className="w-12 text-right font-mono font-semibold text-ink tabular-nums">
                  {item.previewScore.toFixed(1)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {tips && (
        <section>
          <div className="double-rule flex items-baseline justify-between gap-2 pb-1.5">
            <h2 className="text-lg font-bold text-ink">
              เลขจากสำนัก {formatThaiDateLong(tips.draw_date)}
            </h2>
            <span className="text-xs text-ink-muted">{tips.sources.length} แหล่ง</span>
          </div>

          <div className="mt-3 space-y-3">
            {tips.sources.length === 0 ? (
              <div className="border border-rule-strong bg-paper-alt px-4 py-6 text-center">
                <p className="text-sm font-bold text-ink">
                  ยังไม่มีข่าวแนวทางสำหรับ{formatThaiDateLong(tips.draw_date)}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  ข่าวจากสำนักดังมักเริ่มเผยแพร่ช่วง 5–7 วันก่อนวันออกรางวัล
                  ระบบจะตรวจเช็กและดึงให้อัตโนมัติทุกวันเวลา 08:00 และ 20:00 น.
                  (ระหว่างนี้หน้าแรกคำนวณจากสถิติทางการ 100%)
                </p>
              </div>
            ) : (
              tips.sources.map((src) => (
              <article
                key={src.id}
                className="border border-rule-strong bg-paper p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-ink">{src.name}</h3>
                      {(() => {
                        const badge =
                          METHOD_BADGE[src.extraction_method ?? "manual"] ?? METHOD_BADGE.manual;
                        return (
                          <span
                            className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        );
                      })()}
                    </div>
                    {src.note && <p className="mt-1 text-[11px] text-ink-muted">{src.note}</p>}
                    {src.published_at && (
                      <p className="mt-0.5 font-mono text-[10px] text-ink-muted tabular-nums">
                        เผยแพร่ {formatUpdatedTime(src.published_at)}
                      </p>
                    )}
                  </div>
                  {src.url && (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[2px] border border-rule px-2 text-[11px] text-ink-muted hover:text-ink"
                    >
                      ที่มา <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 border-t border-rule pt-2.5 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-ink-muted">ท้าย 2 ตัว: </span>
                    <span className="font-mono font-bold text-ink tabular-nums">
                      {src.numbers.last2.length > 0 ? src.numbers.last2.join(", ") : "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted">ท้าย 3 ตัว: </span>
                    <span className="font-mono font-bold text-ink tabular-nums">
                      {src.numbers.last3.length > 0 ? src.numbers.last3.join(", ") : "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted">หน้า 3 ตัว: </span>
                    <span className="font-mono font-bold text-ink tabular-nums">
                      {src.numbers.front3.length > 0 ? src.numbers.front3.join(", ") : "-"}
                    </span>
                  </div>
                </div>
              </article>
              ))
            )}
          </div>
        </section>
      )}

      <section>
        <div className="double-rule flex items-baseline justify-between pb-1.5">
          <h2 className="text-lg font-bold text-ink">ตารางความแม่นย้อนหลังของสำนัก</h2>
        </div>

        <div className="mt-2 overflow-x-auto border border-rule-strong">
          <table className="w-full min-w-[380px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-rule-strong bg-paper-alt text-ink-muted">
                <th className="px-2.5 py-2 font-semibold">สำนัก</th>
                <th className="px-2.5 py-2 text-right font-semibold">งวดที่เก็บ</th>
                <th className="px-2.5 py-2 text-right font-semibold">ถูก 2 ตัว</th>
                <th className="px-2.5 py-2 text-right font-semibold">น้ำหนัก</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {sources.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-ink-muted">
                    ยังไม่มีข้อมูลสำนักในระบบ
                  </td>
                </tr>
              ) : (
                sources.map((s) => (
                  <tr key={s.id}>
                    <td className="px-2.5 py-2 font-medium text-ink">{s.name}</td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                      {s.draws_tracked}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                      {s.draws_evaluated > 0 && s.hit_rate_last2 !== null
                        ? `${s.hits_last2}/${s.draws_evaluated} (${(s.hit_rate_last2 * 100).toFixed(0)}%)`
                        : "รอออกผล"}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                      {s.weight.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
