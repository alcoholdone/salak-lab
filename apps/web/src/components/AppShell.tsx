"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, Newspaper, SearchCheck, Users } from "lucide-react";
import { cn } from "@/lib/cn";
import { fetchIndex } from "@/lib/data";
import { formatThaiDateShort, getCountdownLabel } from "@/lib/thai-date";
import { ThemeToggle } from "./ThemeToggle";

const NAV_ITEMS = [
  { href: "/", label: "งวดนี้", icon: Newspaper },
  { href: "/stats", label: "สถิติ", icon: BarChart3 },
  { href: "/check", label: "ตรวจหวย", icon: SearchCheck },
  { href: "/sources", label: "สำนัก", icon: Users },
] as const;

function isRouteActive(pathname: string, href: string): boolean {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (href === "/") return clean === "/";
  return clean === href || clean.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const [nextDrawLabel, setNextDrawLabel] = useState<string>("กำลังโหลด...");

  useEffect(() => {
    let active = true;
    fetchIndex()
      .then((idx) => {
        if (!active) return;
        const shortDate = formatThaiDateShort(idx.next_draw);
        const countdown = getCountdownLabel(idx.next_draw);
        setNextDrawLabel(`${shortDate} · ${countdown}`);
      })
      .catch(() => {
        if (active) setNextDrawLabel("ตารางผลสลากไทย");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-dvh flex flex-col bg-paper text-ink">
      <header className="sticky top-0 z-30 border-b border-rule-strong bg-paper">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <Link href="/" className="flex min-w-0 flex-col leading-tight">
            <span className="text-base font-bold tracking-tight text-ink">
              สลากวิเคราะห์
            </span>
            <span className="truncate font-mono text-[11px] text-ink-muted tabular-nums">
              {nextDrawLabel}
            </span>
          </Link>

          <nav
            aria-label="เมนูหลัก (เดสก์ท็อป)"
            className="hidden items-center gap-1 sm:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = isRouteActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex h-10 items-center rounded-[2px] px-3 text-sm font-medium transition-colors",
                    active
                      ? "bg-ink text-paper"
                      : "text-ink-muted hover:bg-paper-alt hover:text-ink"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-5 pb-24 sm:pb-12">
        {children}
      </main>

      <footer className="hidden border-t border-rule px-4 py-6 text-center text-xs text-ink-muted sm:block">
        สลากแต่ละงวดออกรางวัลด้วยการสุ่มอิสระ ข้อมูลและคะแนนมีไว้เพื่อการศึกษาทางสถิติเท่านั้น ไม่มีการรับแทงหรือจำหน่ายสลาก
      </footer>

      <nav
        aria-label="เมนูหลัก (มือถือ)"
        className="fixed right-0 bottom-0 left-0 z-30 border-t border-rule-strong bg-paper sm:hidden"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-[56px] flex-col items-center justify-center gap-1 border-r border-rule last:border-r-0 text-[11px] font-medium",
                  active ? "bg-paper-alt text-stamp-red font-bold" : "text-ink-muted"
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
