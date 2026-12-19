"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Trash2 } from "lucide-react";
import { LottoPicker, type LottoPickerOption } from "@/components/LottoPicker";
import { fetchFullDrawsByYear } from "@/lib/data";
import type { DrawRecord, FullDrawRecord } from "@/lib/schemas";
import { formatThaiDateLong, formatThaiDateShort } from "@/lib/thai-date";

interface SavedTicket {
  id: string;
  number: string;
  drawDate: string;
  savedAt: string;
}

interface MatchResult {
  tier: string;
  amount: string;
}

const STORAGE_KEY = "my_lotto_saved_tickets_v1";
const TICKETS_EVENT = "my-lotto-tickets-updated";
const EMPTY_TICKETS: SavedTicket[] = [];

let cachedRaw: string | null = null;
let cachedParsed: SavedTicket[] = EMPTY_TICKETS;

function subscribeTickets(callback: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(TICKETS_EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(TICKETS_EVENT, callback);
  };
}

function getTicketsSnapshot(): SavedTicket[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_TICKETS;
      return cachedParsed;
    }
    const parsed = JSON.parse(raw) as unknown;
    cachedParsed = Array.isArray(parsed) ? (parsed as SavedTicket[]) : EMPTY_TICKETS;
    return cachedParsed;
  } catch {
    return EMPTY_TICKETS;
  }
}

function getTicketsServerSnapshot(): SavedTicket[] {
  return EMPTY_TICKETS;
}

function checkNumberAgainstDraw(
  num: string,
  draw: DrawRecord,
  fullDraw?: FullDrawRecord | null
): MatchResult[] {
  const hits: MatchResult[] = [];
  if (num.length !== 6) return hits;

  if (num === draw.first) {
    hits.push({ tier: "รางวัลที่ 1", amount: "6,000,000 บาท" });
  }
  const firstInt = Number(draw.first);
  const ticketInt = Number(num);
  if (
    fullDraw?.near1.includes(num) ||
    (draw.first.length === 6 &&
      Number.isFinite(firstInt) &&
      Number.isFinite(ticketInt) &&
      Math.abs(ticketInt - firstInt) === 1)
  ) {
    hits.push({ tier: "รางวัลข้างเคียงรางวัลที่ 1", amount: "100,000 บาท" });
  }

  if (fullDraw) {
    if (fullDraw.second.includes(num)) {
      hits.push({ tier: "รางวัลที่ 2", amount: "200,000 บาท" });
    }
    if (fullDraw.third.includes(num)) {
      hits.push({ tier: "รางวัลที่ 3", amount: "80,000 บาท" });
    }
    if (fullDraw.fourth.includes(num)) {
      hits.push({ tier: "รางวัลที่ 4", amount: "40,000 บาท" });
    }
    if (fullDraw.fifth.includes(num)) {
      hits.push({ tier: "รางวัลที่ 5", amount: "20,000 บาท" });
    }
  }

  if (draw.front3.includes(num.slice(0, 3))) {
    hits.push({ tier: "รางวัลเลขหน้า 3 ตัว", amount: "4,000 บาท" });
  }
  if (draw.last3.includes(num.slice(3, 6))) {
    hits.push({ tier: "รางวัลเลขท้าย 3 ตัว", amount: "4,000 บาท" });
  }
  if (num.slice(4, 6) === draw.last2) {
    hits.push({ tier: "รางวัลเลขท้าย 2 ตัว", amount: "2,000 บาท" });
  }
  return hits;
}

function isLikelyRescheduled(drawDate: string): boolean {
  const day = Number(drawDate.slice(8, 10));
  return day !== 1 && day !== 16;
}

interface TicketCheckerProps {
  draws: DrawRecord[];
  defaultDrawDate: string;
  generatedAt?: string;
}

export function TicketChecker({
  draws,
  defaultDrawDate,
  generatedAt,
}: TicketCheckerProps) {
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [selectedDate, setSelectedDate] = useState<string>(defaultDrawDate);
  const [checkedNumber, setCheckedNumber] = useState<string | null>(null);
  const [fullByYear, setFullByYear] = useState<Record<number, FullDrawRecord[]>>({});
  const savedTickets = useSyncExternalStore(
    subscribeTickets,
    getTicketsSnapshot,
    getTicketsServerSnapshot
  );
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Lazily load full 168-prize draw data for the selected year
  const selectedYear = Number(selectedDate.slice(0, 4));
  useEffect(() => {
    if (!Number.isFinite(selectedYear) || selectedYear in fullByYear) return;
    let active = true;
    fetchFullDrawsByYear(selectedYear, generatedAt).then((list) => {
      if (!active) return;
      setFullByYear((prev) => ({ ...prev, [selectedYear]: list }));
    });
    return () => {
      active = false;
    };
  }, [selectedYear, generatedAt, fullByYear]);

  const persistTickets = (next: SavedTicket[]) => {
    try {
      const serialized = JSON.stringify(next);
      localStorage.setItem(STORAGE_KEY, serialized);
      cachedRaw = serialized;
      cachedParsed = next;
      window.dispatchEvent(new Event(TICKETS_EVENT));
    } catch {
      // ignore storage errors
    }
  };

  const selectedDraw = useMemo(
    () => draws.find((d) => d.draw_date === selectedDate) ?? draws[0] ?? null,
    [draws, selectedDate]
  );

  const selectedFullDraw = useMemo(() => {
    const yearList = fullByYear[selectedYear];
    if (!yearList) return null;
    return yearList.find((d) => d.draw_date === selectedDate) ?? null;
  }, [fullByYear, selectedYear, selectedDate]);

  const drawOptions = useMemo<LottoPickerOption[]>(
    () =>
      draws.map((d) => ({
        value: d.draw_date,
        label: `งวด ${formatThaiDateShort(d.draw_date)}`,
        sublabel: formatThaiDateLong(d.draw_date),
        badge: isLikelyRescheduled(d.draw_date) ? "เลื่อนวัน" : undefined,
        searchText: `${d.draw_date} ${formatThaiDateLong(d.draw_date)}`,
      })),
    [draws]
  );

  const handleDigitChange = (index: number, rawVal: string) => {
    const clean = rawVal.replace(/\D/g, "");
    if (clean.length > 1) {
      const next = [...digits];
      for (let i = 0; i < 6 && index + i < 6 && i < clean.length; i++) {
        next[index + i] = clean[i] ?? "";
      }
      setDigits(next);
      const focusIdx = Math.min(5, index + clean.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    if (clean && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const currentNumber = digits.join("");
  const isComplete = currentNumber.length === 6;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isComplete || !selectedDraw) return;
    setCheckedNumber(currentNumber);
    const id = `${selectedDraw.draw_date}-${currentNumber}`;
    if (!savedTickets.some((t) => t.id === id)) {
      persistTickets(
        [
          {
            id,
            number: currentNumber,
            drawDate: selectedDraw.draw_date,
            savedAt: new Date().toISOString(),
          },
          ...savedTickets,
        ].slice(0, 30)
      );
    }
  };

  const handleClear = () => {
    setDigits(["", "", "", "", "", ""]);
    setCheckedNumber(null);
    inputRefs.current[0]?.focus();
  };

  const results = useMemo(() => {
    if (!checkedNumber || !selectedDraw) return null;
    return checkNumberAgainstDraw(checkedNumber, selectedDraw, selectedFullDraw);
  }, [checkedNumber, selectedDraw, selectedFullDraw]);

  const removeTicket = (id: string) => {
    persistTickets(savedTickets.filter((t) => t.id !== id));
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="border-y-2 border-ink bg-paper py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink-muted">เลือกงวดที่ต้องการตรวจ</span>
          <LottoPicker
            value={selectedDate}
            options={drawOptions}
            onChange={(nextDate) => {
              setSelectedDate(nextDate);
              setCheckedNumber(null);
            }}
            title="เลือกงวดที่ต้องการตรวจ"
            ariaLabel="เลือกงวดที่ต้องการตรวจ"
            searchable
            searchPlaceholder="ค้นหาวันที่หรือเดือน เช่น 16 พ.ค."
            className="min-w-[165px]"
          />
        </div>

        <fieldset className="mt-5">
          <legend className="text-xs font-semibold text-ink-muted">
            กรอกเลขสลาก 6 หลัก (รองรับการวางเลขทั้งชุด)
          </legend>
          <div className="mt-2 grid grid-cols-6 gap-2 sm:gap-3">
            {digits.map((val, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                maxLength={6}
                value={val}
                aria-label={`หลักที่ ${idx + 1}`}
                onChange={(e) => handleDigitChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                className="h-14 w-full rounded-[2px] border border-rule-strong bg-paper-alt text-center font-mono text-2xl font-bold text-ink tabular-nums focus:border-ticket-green focus:outline-2 focus:outline-offset-[-1px] focus:outline-ticket-green sm:h-16 sm:text-3xl"
              />
            ))}
          </div>
        </fieldset>

        <div className="mt-5 flex gap-2">
          <button
            type="submit"
            disabled={!isComplete}
            className="min-h-[48px] flex-1 rounded-[2px] bg-ticket-green px-4 text-sm font-bold text-ticket-green-ink transition-opacity disabled:opacity-40"
          >
            ตรวจผลรางวัล
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="min-h-[48px] rounded-[2px] border border-rule-strong px-4 text-sm font-medium text-ink hover:bg-paper-alt"
          >
            ล้างเลข
          </button>
        </div>

        <p className="mt-2.5 text-[11px] text-ink-muted">
          {selectedFullDraw
            ? "โหมดตรวจเต็ม: ตรวจครบทุกรางวัล (รางวัลที่ 1–5, ข้างเคียง, เลขหน้า 3 ตัว, เลขท้าย 3 ตัว และเลขท้าย 2 ตัว)"
            : "โหมดตรวจหลัก: กำลังโหลดข้อมูลรางวัลที่ 2–5 หรือไม่มีข้อมูลชุดเต็มสำหรับงวดนี้"}
        </p>
      </form>

      {checkedNumber && selectedDraw && results !== null && (
        <div
          className="border border-rule-strong bg-paper-alt p-4"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs text-ink-muted">
                ผลการตรวจงวด {formatThaiDateShort(selectedDraw.draw_date)}
              </p>
              <p className="font-mono text-3xl font-bold tracking-[0.14em] text-ink tabular-nums">
                {checkedNumber}
              </p>
            </div>
            {results.length > 0 ? (
              <span className="stamp-badge text-sm">ถูกรางวัล</span>
            ) : (
              <span className="rounded-[2px] border border-rule-strong px-2.5 py-1 text-xs font-semibold text-ink-muted">
                {selectedFullDraw ? "ไม่ถูกรางวัล" : "ไม่ถูกรางวัลหลัก"}
              </span>
            )}
          </div>

          {results.length > 0 ? (
            <ul className="mt-3 divide-y divide-rule border-t border-rule">
              {results.map((r) => (
                <li key={r.tier} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-semibold text-stamp-red">{r.tier}</span>
                  <span className="font-mono font-bold text-ink tabular-nums">{r.amount}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-ink-muted">
              {selectedFullDraw
                ? "ตรวจครบทั้งรางวัลที่ 1–5 (168 รางวัล), เลขหน้า 3 ตัว, เลขท้าย 3 ตัว และเลขท้าย 2 ตัวแล้ว"
                : "ตรวจเฉพาะรางวัลที่ 1, ข้างเคียงรางวัลที่ 1, เลขหน้า 3 ตัว, เลขท้าย 3 ตัว และเลขท้าย 2 ตัว (โปรดตรวจรางวัลที่ 2–5 เพิ่มเติมกับสำนักงานสลากฯ)"}
            </p>
          )}
        </div>
      )}

      {savedTickets.length > 0 && (
        <section>
          <div className="double-rule flex items-baseline justify-between pb-1.5">
            <h2 className="text-base font-bold text-ink">สลากที่เคยตรวจ (บันทึกในเครื่อง)</h2>
            <button
              type="button"
              onClick={() => persistTickets([])}
              className="text-xs text-ink-muted underline"
            >
              ล้างทั้งหมด
            </button>
          </div>
          <ul className="divide-y divide-rule border-b border-rule">
            {savedTickets.map((t) => {
              const d = draws.find((x) => x.draw_date === t.drawDate);
              const yearNum = Number(t.drawDate.slice(0, 4));
              const fd = fullByYear[yearNum]?.find((x) => x.draw_date === t.drawDate) ?? null;
              const hits = d ? checkNumberAgainstDraw(t.number, d, fd) : [];
              return (
                <li key={t.id} className="flex items-center justify-between gap-2 py-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDigits(t.number.split(""));
                      setSelectedDate(t.drawDate);
                      setCheckedNumber(t.number);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className="font-mono text-lg font-bold tracking-wider text-ink tabular-nums">
                      {t.number}
                    </span>
                    <span className="truncate text-xs text-ink-muted">
                      {formatThaiDateShort(t.drawDate)}
                    </span>
                    {hits.length > 0 && (
                      <span className="shrink-0 font-sans text-[11px] font-bold text-stamp-red">
                        ถูก {hits.length} รางวัล
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTicket(t.id)}
                    aria-label={`ลบเลข ${t.number}`}
                    className="inline-flex h-10 w-10 items-center justify-center text-ink-muted hover:text-stamp-red"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
