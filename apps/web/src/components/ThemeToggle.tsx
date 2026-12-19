"use client";

import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";

const STORAGE_KEY = "color-scheme";

function getSystemScheme(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getRenderedScheme(): "light" | "dark" {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const content = meta?.content;
  if (content === "light" || content === "dark") return content;
  return getSystemScheme();
}

export function ThemeToggle() {
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
      if (!meta) return;
      meta.content = e.newValue === "light" || e.newValue === "dark" ? e.newValue : "light dark";
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const handleToggle = () => {
    const current = getRenderedScheme();
    const target: "light" | "dark" = current === "dark" ? "light" : "dark";
    const system = getSystemScheme();
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

    try {
      if (target === system) {
        localStorage.removeItem(STORAGE_KEY);
        if (meta) meta.content = "light dark";
      } else {
        localStorage.setItem(STORAGE_KEY, target);
        if (meta) meta.content = target;
      }
    } catch {
      if (meta) meta.content = target;
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      className="inline-flex h-11 w-11 items-center justify-center rounded-[2px] border border-rule bg-paper text-ink transition-colors hover:bg-paper-alt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ticket-green"
      aria-label="สลับโหมดสว่าง/มืด"
    >
      <span className="theme-icon-moon" aria-hidden="true">
        <Moon className="h-4 w-4" />
      </span>
      <span className="theme-icon-sun" aria-hidden="true">
        <Sun className="h-4 w-4" />
      </span>
      <span className="sr-only">สลับธีม</span>
    </button>
  );
}
