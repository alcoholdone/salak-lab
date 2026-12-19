"use client";

import { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/cn";

type GeneratorMode = "permute" | "door19" | "sweepFront" | "sweepBack";

function permuteUnique(chars: string[]): string[] {
  const results = new Set<string>();
  const helper = (path: string, remaining: string[]) => {
    if (remaining.length === 0) {
      results.add(path);
      return;
    }
    for (let i = 0; i < remaining.length; i++) {
      helper(path + remaining[i], [...remaining.slice(0, i), ...remaining.slice(i + 1)]);
    }
  };
  helper("", chars);
  return [...results].sort();
}

function isDoubleDigit(num: string): boolean {
  if (num.length === 2) return num[0] === num[1];
  if (num.length === 3) return num[0] === num[1] || num[1] === num[2] || num[0] === num[2];
  return false;
}

export function ThaiWheelGenerator() {
  const [mode, setMode] = useState<GeneratorMode>("permute");
  const [input, setInput] = useState("472");
  const [excludeDouble, setExcludeDouble] = useState(false);
  const [copied, setCopied] = useState(false);

  const generated = useMemo<string[]>(() => {
    const digitsOnly = input.replace(/\D/g, "");
    let list: string[] = [];

    if (mode === "permute") {
      const sliced = digitsOnly.slice(0, 3);
      if (sliced.length === 2 || sliced.length === 3) {
        list = permuteUnique(sliced.split(""));
      }
    } else if (mode === "door19") {
      const d = digitsOnly.slice(0, 1);
      if (d) {
        const set = new Set<string>();
        for (let i = 0; i <= 9; i++) {
          set.add(`${d}${i}`);
          set.add(`${i}${d}`);
        }
        list = [...set].sort();
      }
    } else if (mode === "sweepFront") {
      const d = digitsOnly.slice(0, 1);
      if (d) list = Array.from({ length: 10 }, (_, i) => `${d}${i}`);
    } else if (mode === "sweepBack") {
      const d = digitsOnly.slice(0, 1);
      if (d) list = Array.from({ length: 10 }, (_, i) => `${i}${d}`);
    }

    if (excludeDouble) {
      list = list.filter((n) => !isDoubleDigit(n));
    }
    return list;
  }, [mode, input, excludeDouble]);

  const handleCopy = async () => {
    if (generated.length === 0) return;
    try {
      await navigator.clipboard.writeText(generated.join(" "));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section>
      <div className="double-rule flex flex-wrap items-baseline justify-between gap-2 pb-1.5">
        <h2 className="text-lg font-bold text-ink">ตัวช่วยจัดชุดเลข (กลับเลข / 19 ประตู / รูด)</h2>
        <span className="font-mono text-xs text-ink-muted tabular-nums">
          {generated.length} ชุด
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {(
          [
            ["permute", "กลับ 2/3 ตัว"],
            ["door19", "19 ประตู"],
            ["sweepFront", "รูดหน้า"],
            ["sweepBack", "รูดหลัง"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setMode(id);
              if (id !== "permute" && input.length > 1) setInput(input[0] ?? "7");
              if (id === "permute" && input.length < 2) setInput("472");
            }}
            className={cn(
              "min-h-[40px] rounded-[2px] border px-2 text-xs font-semibold transition-colors",
              mode === id
                ? "border-ink bg-ink text-paper"
                : "border-rule-strong bg-paper text-ink-muted hover:bg-paper-alt hover:text-ink"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 border border-rule-strong bg-paper-alt p-3">
        <label className="flex flex-1 items-center gap-2 text-xs font-medium text-ink">
          <span className="shrink-0">
            {mode === "permute" ? "ใส่เลข 2–3 หลัก" : "ใส่เลขเด่น 1 ตัว"}
          </span>
          <input
            type="text"
            inputMode="numeric"
            maxLength={mode === "permute" ? 3 : 1}
            value={input}
            onChange={(e) => setInput(e.target.value.replace(/\D/g, ""))}
            placeholder={mode === "permute" ? "เช่น 472" : "0-9"}
            className="min-h-[42px] w-24 rounded-[2px] border border-rule-strong bg-paper px-3 text-center font-mono text-lg font-bold tracking-widest text-ink tabular-nums"
          />
        </label>

        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-xs text-ink">
          <input
            type="checkbox"
            checked={excludeDouble}
            onChange={(e) => setExcludeDouble(e.target.checked)}
            className="h-4 w-4 accent-ticket-green"
          />
          <span>ตัดเลขเบิ้ล</span>
        </label>

        <button
          type="button"
          onClick={() => void handleCopy()}
          disabled={generated.length === 0}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[2px] border border-rule-strong bg-paper px-3 text-xs font-semibold text-ink hover:bg-paper-alt disabled:opacity-40"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-ticket-green" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? "คัดลอกแล้ว" : "คัดลอกชุดเลข"}</span>
        </button>
      </div>

      {generated.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {generated.map((num) => (
            <span
              key={num}
              className="rounded-[2px] border border-rule-strong bg-paper px-2.5 py-1.5 font-mono text-base font-bold tracking-wider text-ink tabular-nums"
            >
              {num}
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-xs text-ink-muted">
          {mode === "permute"
            ? "กรุณากรอกตัวเลข 2 หรือ 3 หลักเพื่อสร้างชุดเลขกลับ"
            : "กรุณากรอกตัวเลข 1 หลัก (0–9)"}
        </p>
      )}
    </section>
  );
}
