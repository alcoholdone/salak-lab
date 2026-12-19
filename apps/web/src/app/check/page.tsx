"use client";

import { useEffect, useState } from "react";
import { TicketChecker } from "@/components/TicketChecker";
import { fetchDrawsByYear, fetchIndex } from "@/lib/data";
import type { DrawRecord } from "@/lib/schemas";

export default function CheckPage() {
  const [draws, setDraws] = useState<DrawRecord[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const idx = await fetchIndex();
        const recentYears = idx.available_years.slice(-2);
        const batches = await Promise.all(
          recentYears.map((y) => fetchDrawsByYear(y, idx.generated_at))
        );
        if (!active) return;
        const merged = batches
          .flat()
          .filter((d) => d.status === "final")
          .sort((a, b) => b.draw_date.localeCompare(a.draw_date));
        setGeneratedAt(idx.generated_at);
        setDraws(merged);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "โหลดข้อมูลงวดไม่สำเร็จ");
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
        {error}
      </div>
    );
  }

  if (draws.length === 0) {
    return (
      <div className="space-y-4">
        <div className="print-skeleton h-8 w-40" />
        <div className="print-skeleton h-48 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="border-b border-rule pb-3">
        <h1 className="text-2xl font-bold text-ink">ตรวจสลากกินแบ่งรัฐบาล</h1>
        <p className="mt-1 text-xs text-ink-muted">
          ตรวจผลย้อนหลังได้จากฐานข้อมูลล่าสุด {draws.length} งวด (บันทึกเลขไว้ในเครื่องอัตโนมัติ)
        </p>
      </header>
      <TicketChecker
        draws={draws}
        defaultDrawDate={draws[0].draw_date}
        generatedAt={generatedAt}
      />
    </div>
  );
}
