"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import type { TopItem } from "@/lib/schemas";
import { formatThaiDateShort } from "@/lib/thai-date";

const SIGNAL_LABELS: Record<string, string> = {
  freq: "ความถี่ระยะยาว (20 ปี)",
  hot: "ความแรงช่วงล่าสุด (EWMA)",
  gap: "รอบที่หายไป (Overdue)",
  month: "สถิติงวดเดือนเดียวกัน",
  carry: "ความเชื่อมโยงงวดก่อน",
  consensus: "ฉันทามติจากสำนัก",
  positional: "ความเด่นเฉลี่ยรายหลัก",
};

interface ScoreDetailSheetProps {
  item: TopItem | null;
  prizeLabel: string;
  sourceNameMap: Record<string, string>;
  onClose: () => void;
}

export function ScoreDetailSheet({
  item,
  prizeLabel,
  sourceNameMap,
  onClose,
}: ScoreDetailSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (item) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [item]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => onClose();
    dialog.addEventListener("close", handleClose);

    // Safari fallback for browsers without native closedby support
    const handleClickFallback = (event: MouseEvent) => {
      if ("closedBy" in HTMLDialogElement.prototype) return;
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener("click", handleClickFallback);

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("click", handleClickFallback);
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      className="bottom-sheet"
    >
      {item && (
        <div className="p-5">
          <div className="flex items-start justify-between border-b border-rule pb-3">
            <div>
              <p className="text-xs font-medium text-ink-muted">{prizeLabel}</p>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="font-mono text-4xl font-bold tracking-wider text-stamp-red tabular-nums">
                  {item.number}
                </span>
                <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                  คะแนน {item.score.toFixed(1)} / 100
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="inline-flex h-11 w-11 items-center justify-center rounded-[2px] border border-rule text-ink hover:bg-paper-alt"
              aria-label="ปิดหน้าต่างรายละเอียด"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-b border-rule pb-4 text-sm">
            <div>
              <div className="text-xs text-ink-muted">คะแนนสถิติทางการ</div>
              <div className="font-mono text-lg font-semibold tabular-nums">
                {item.stats_score.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-xs text-ink-muted">คะแนนฉันทามติสำนัก</div>
              <div className="font-mono text-lg font-semibold tabular-nums">
                {item.consensus_score.toFixed(1)}
              </div>
            </div>
          </div>

          {(item.last_seen_date || item.gap !== null) && (
            <div className="mt-4 border-b border-rule pb-4 text-sm">
              <p className="text-ink">
                {item.gap === null
                  ? "ยังไม่เคยออกรางวัลในฐานข้อมูลชุดนี้"
                  : item.gap === 0
                  ? `เพิ่งออกในงวดล่าสุด (${item.last_seen_date ? formatThaiDateShort(item.last_seen_date) : "-"})`
                  : `ไม่ออกมา ${item.gap} งวดแล้ว (ปกติออกทุก ~${item.mean_gap ?? "-"} งวด · ล่าสุด ${
                      item.last_seen_date ? formatThaiDateShort(item.last_seen_date) : "-"
                    })`}
              </p>
            </div>
          )}

          <div className="mt-4">
            <h3 id={titleId} className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              แยกตามสัญญาณ (Z-Score)
            </h3>
            <div className="mt-2 divide-y divide-rule border-t border-b border-rule">
              {Object.entries(item.signals).map(([key, val]) => {
                const barPct = Math.min(100, Math.max(0, 50 + val * 18));
                return (
                  <div key={key} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <span className="min-w-0 flex-1 text-ink">
                      {SIGNAL_LABELS[key] ?? key}
                    </span>
                    <div className="h-2 w-24 border border-rule bg-paper-alt">
                      <div
                        className={val >= 0 ? "h-full bg-ticket-green" : "h-full bg-stamp-red"}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono tabular-nums text-ink-muted">
                      {val >= 0 ? "+" : ""}
                      {val.toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {item.sources.length > 0 && (
            <div className="mt-4">
              <div className="text-xs font-bold text-ink-muted">สำนักที่ให้เลขนี้</div>
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {item.sources.map((sid) => (
                  <li
                    key={sid}
                    className="rounded-[2px] border border-rule-strong bg-paper-alt px-2 py-0.5 text-xs text-ink"
                  >
                    {sourceNameMap[sid] ?? sid}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mt-4 text-[11px] leading-relaxed text-ink-muted">
            คะแนนนี้เป็นเพียงดัชนีสรุปสัญญาณทางสถิติย้อนหลัง ไม่ใช่ความน่าจะเป็นในการออกรางวัลจริง
          </p>
        </div>
      )}
    </dialog>
  );
}
