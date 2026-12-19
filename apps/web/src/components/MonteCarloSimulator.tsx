"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";

interface SimulationResult {
  trials: number;
  totalSpent: number;
  medianNet: number;
  avgNet: number;
  profitChancePct: number;
  roiPct: number;
  p10Net: number;
  p90Net: number;
  bestPrizeHitCount: number;
}

const TICKET_PRICE = 80;
const DRAWS_PER_YEAR = 24;

// Official Thai GLO prize payout per 1 winning ticket (independent odds per ticket):
const PRIZE_ODDS: ReadonlyArray<{ prob: number; payout: number }> = [
  { prob: 1 / 1_000_000, payout: 6_000_000 }, // 1st
  { prob: 2 / 1_000_000, payout: 100_000 }, // near 1st
  { prob: 5 / 1_000_000, payout: 200_000 }, // 2nd
  { prob: 10 / 1_000_000, payout: 80_000 }, // 3rd
  { prob: 50 / 1_000_000, payout: 40_000 }, // 4th
  { prob: 100 / 1_000_000, payout: 20_000 }, // 5th
  { prob: 2 / 1_000, payout: 4_000 }, // front 3
  { prob: 2 / 1_000, payout: 4_000 }, // last 3
  { prob: 1 / 100, payout: 2_000 }, // last 2
];

function runMonteCarlo(ticketsPerDraw: number, years: number, trials = 1000): SimulationResult {
  const totalTickets = ticketsPerDraw * DRAWS_PER_YEAR * years;
  const totalSpent = totalTickets * TICKET_PRICE;
  const nets: number[] = [];
  let profitCount = 0;
  let bigWinCount = 0;
  let sumNet = 0;

  for (let t = 0; t < trials; t++) {
    let won = 0;
    let hitBig = false;
    // Sample total draws using direct Bernoulli per independent prize tier with Poisson-like shortcut?
    // Keep exact fast loop for up to 20*24*20 = 9600 tickets? Better: sample binomial via normal/exact Poisson!
    for (const tier of PRIZE_ODDS) {
      const expected = totalTickets * tier.prob;
      let hits = 0;
      if (expected < 15) {
        // Knuth exact Poisson algorithm
        const L = Math.exp(-expected);
        let k = 0;
        let p = 1;
        do {
          k++;
          p *= Math.random();
        } while (p > L);
        hits = k - 1;
      } else {
        // Box-Muller normal approximation for large lambda
        const u1 = Math.max(Math.random(), 1e-12);
        const u2 = Math.random();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        hits = Math.max(0, Math.round(expected + Math.sqrt(expected) * z));
      }
      if (hits > 0) {
        won += hits * tier.payout;
        if (tier.payout >= 20_000) hitBig = true;
      }
    }
    const net = won - totalSpent;
    nets.push(net);
    sumNet += net;
    if (net > 0) profitCount++;
    if (hitBig) bigWinCount++;
  }

  nets.sort((a, b) => a - b);
  const medianNet = nets[Math.floor(trials * 0.5)] ?? 0;
  const p10Net = nets[Math.floor(trials * 0.1)] ?? 0;
  const p90Net = nets[Math.floor(trials * 0.9)] ?? 0;
  const avgNet = sumNet / trials;

  return {
    trials,
    totalSpent,
    medianNet: Math.round(medianNet),
    avgNet: Math.round(avgNet),
    profitChancePct: (profitCount / trials) * 100,
    roiPct: totalSpent > 0 ? (avgNet / totalSpent) * 100 : 0,
    p10Net: Math.round(p10Net),
    p90Net: Math.round(p90Net),
    bestPrizeHitCount: bigWinCount,
  };
}

function formatBaht(val: number): string {
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toLocaleString("th-TH")} ฿`;
}

export function MonteCarloSimulator() {
  const [ticketsPerDraw, setTicketsPerDraw] = useState(2);
  const [years, setYears] = useState(10);
  const [result, setResult] = useState<SimulationResult | null>(null);

  const handleRun = () => {
    setResult(runMonteCarlo(ticketsPerDraw, years, 1000));
  };

  return (
    <section>
      <div className="double-rule flex flex-wrap items-baseline justify-between gap-2 pb-1.5">
        <h2 className="text-lg font-bold text-ink">จำลองการซื้อระยะยาว (Monte Carlo)</h2>
        <span className="text-xs text-ink-muted">ราคาใบละ 80 บาท</span>
      </div>

      <p className="mt-2 text-xs text-ink-muted">
        จำลองเหตุการณ์สุ่ม 1,000 รูปแบบตามโอกาสจริงและเงินรางวัลทางการของสำนักงานสลากฯ (รางวัลที่ 1–5, ข้างเคียง, หน้า/ท้าย 3 ตัว และท้าย 2 ตัว)
      </p>

      <div className="mt-3 space-y-4 border border-rule-strong bg-paper-alt p-4">
        <div>
          <div className="flex justify-between font-mono text-xs font-semibold tabular-nums">
            <span>จำนวนสลากต่องวด</span>
            <span>{ticketsPerDraw} ใบ ({(ticketsPerDraw * TICKET_PRICE).toLocaleString("th-TH")} บาท/งวด)</span>
          </div>
          <input
            type="range"
            min={1}
            max={20}
            value={ticketsPerDraw}
            onChange={(e) => setTicketsPerDraw(Number(e.target.value))}
            className="lotto-range mt-1.5 h-8 w-full cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between font-mono text-xs font-semibold tabular-nums">
            <span>ระยะเวลาที่ซื้อ</span>
            <span>{years} ปี ({years * DRAWS_PER_YEAR} งวด)</span>
          </div>
          <input
            type="range"
            min={1}
            max={20}
            value={years}
            onChange={(e) => setYears(Number(e.target.value))}
            className="lotto-range mt-1.5 h-8 w-full cursor-pointer"
          />
        </div>

        <button
          type="button"
          onClick={handleRun}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[2px] bg-ticket-green px-4 text-sm font-bold text-ticket-green-ink"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>{result ? "จำลองใหม่ 1,000 รอบ" : "เริ่มจำลอง 1,000 รอบ"}</span>
        </button>
      </div>

      {result && (
        <div className="mt-4 border border-rule-strong bg-paper p-4">
          <div className="grid grid-cols-2 gap-3 border-b border-rule pb-3 text-xs sm:grid-cols-4">
            <div>
              <div className="text-ink-muted">เงินลงทุนรวม</div>
              <div className="mt-0.5 font-mono text-base font-bold text-ink tabular-nums">
                {result.totalSpent.toLocaleString("th-TH")} ฿
              </div>
            </div>
            <div>
              <div className="text-ink-muted">กำไร/ขาดทุนมัธยฐาน</div>
              <div
                className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                  result.medianNet >= 0 ? "text-ticket-green" : "text-stamp-red"
                }`}
              >
                {formatBaht(result.medianNet)}
              </div>
            </div>
            <div>
              <div className="text-ink-muted">โอกาสมีกำไรสุทธิ</div>
              <div className="mt-0.5 font-mono text-base font-bold text-ink tabular-nums">
                {result.profitChancePct.toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-ink-muted">ผลตอบแทนเฉลี่ย (ROI)</div>
              <div
                className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                  result.roiPct >= 0 ? "text-ticket-green" : "text-stamp-red"
                }`}
              >
                {result.roiPct >= 0 ? "+" : ""}
                {result.roiPct.toFixed(1)}%
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 text-xs text-ink-muted sm:grid-cols-3">
            <div>
              กรณีแย่ (P10):{" "}
              <strong className="font-mono text-ink tabular-nums">{formatBaht(result.p10Net)}</strong>
            </div>
            <div>
              กรณีดี (P90):{" "}
              <strong className="font-mono text-ink tabular-nums">{formatBaht(result.p90Net)}</strong>
            </div>
            <div>
              ถูกรางวัลที่ 1–5:{" "}
              <strong className="font-mono text-ink tabular-nums">
                {((result.bestPrizeHitCount / result.trials) * 100).toFixed(1)}%
              </strong>{" "}
              ของรอบจำลอง
            </div>
          </div>

          <p className="mt-3 border-t border-rule pt-2 text-[11px] text-ink-muted">
            ค่าคาดหวังทางคณิตศาสตร์ของสลากกินแบ่งรัฐบาลไทยคือ ~48 บาทต่อใบ 80 บาท (ขาดทุนเฉลี่ย ~40% ในระยะยาว)
          </p>
        </div>
      )}
    </section>
  );
}
