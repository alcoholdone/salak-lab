import type { DrawRecord } from "@/lib/schemas";
import { formatThaiDateLong, formatUpdatedTime } from "@/lib/thai-date";

interface NewspaperResultCardProps {
  draw: DrawRecord;
  generatedAt: string;
  totalDraws: number;
}

const STATUS_LABELS: Record<DrawRecord["status"], string> = {
  final: "ตรวจรับรองแล้ว",
  partial: "ทยอยออกรางวัล",
  unverified: "รอตรวจสอบ",
  scheduled: "รอออกรางวัล",
};

export function NewspaperResultCard({
  draw,
  generatedAt,
  totalDraws,
}: NewspaperResultCardProps) {
  return (
    <section
      aria-label="ผลรางวัลสลากกินแบ่งรัฐบาลล่าสุด"
      className="border-y-2 border-ink bg-paper py-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-rule pb-3">
        <div>
          <p className="text-xs font-medium text-ink-muted">ผลรางวัลล่าสุด · ฐานข้อมูล {totalDraws.toLocaleString("th-TH")} งวด</p>
          <h1 className="mt-0.5 text-xl font-bold text-ink sm:text-2xl">
            {formatThaiDateLong(draw.draw_date)}
          </h1>
        </div>
        <span className="stamp-badge text-xs">{STATUS_LABELS[draw.status]}</span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
        <div className="border-b border-rule pb-4 sm:col-span-7 sm:border-r sm:border-b-0 sm:pr-4 sm:pb-0">
          <p className="text-xs font-semibold text-ink-muted">รางวัลที่ 1</p>
          <p className="mt-1 font-mono text-4xl font-bold tracking-[0.14em] text-stamp-red tabular-nums sm:text-5xl">
            {draw.first || "------"}
          </p>
          <p className="mt-1 text-xs text-ink-muted">รางวัลละ 6,000,000 บาท</p>
        </div>

        <div className="flex flex-col justify-center sm:col-span-5 sm:pl-2">
          <p className="text-xs font-semibold text-ink-muted">เลขท้าย 2 ตัว</p>
          <p className="mt-1 font-mono text-4xl font-bold tracking-[0.16em] text-ink tabular-nums sm:text-5xl">
            {draw.last2 || "--"}
          </p>
          <p className="mt-1 text-xs text-ink-muted">รางวัลละ 2,000 บาท</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 border-t border-rule pt-3">
        <div>
          <p className="text-xs font-semibold text-ink-muted">เลขหน้า 3 ตัว</p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-2xl font-bold tracking-wider text-ink tabular-nums">
            {draw.front3.length > 0 ? (
              draw.front3.map((n) => <span key={n}>{n}</span>)
            ) : (
              <span className="text-ink-muted">-</span>
            )}
          </div>
        </div>
        <div className="border-l border-rule pl-4">
          <p className="text-xs font-semibold text-ink-muted">เลขท้าย 3 ตัว</p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-2xl font-bold tracking-wider text-ink tabular-nums">
            {draw.last3.length > 0 ? (
              draw.last3.map((n) => <span key={n}>{n}</span>)
            ) : (
              <span className="text-ink-muted">-</span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2 text-[11px] text-ink-muted">
        <span>แหล่งข้อมูล: {draw.sources.join(", ")}</span>
        <span className="font-mono tabular-nums">
          อัปเดตล่าสุด {formatUpdatedTime(generatedAt)}
        </span>
      </div>
    </section>
  );
}
