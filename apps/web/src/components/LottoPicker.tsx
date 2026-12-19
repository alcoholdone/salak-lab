"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface LottoPickerOption {
  value: string;
  label: string;
  shortLabel?: string;
  sublabel?: string;
  badge?: string;
  searchText?: string;
}

interface LottoPickerProps {
  value: string;
  options: LottoPickerOption[];
  onChange: (value: string) => void;
  title?: string;
  ariaLabel: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  layout?: "list" | "grid";
  fullWidthOptionValue?: string;
  className?: string;
  buttonClassName?: string;
}

export function LottoPicker({
  value,
  options,
  onChange,
  title,
  ariaLabel,
  searchable = false,
  searchPlaceholder = "พิมพ์เพื่อค้นหา...",
  layout = "list",
  fullWidthOptionValue,
  className,
  buttonClassName,
}: LottoPickerProps) {
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const titleId = useId();

  const selected = useMemo(
    () => options.find((o) => o.value === value) ?? options[0] ?? null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !searchable) return options;
    return options.filter((o) => {
      const hay = `${o.label} ${o.shortLabel ?? ""} ${o.sublabel ?? ""} ${o.badge ?? ""} ${
        o.searchText ?? ""
      } ${o.value}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query, searchable]);

  const closePicker = () => {
    setOpen(false);
    setQuery("");
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
  };

  const openPicker = () => {
    const mobile = window.matchMedia("(max-width: 639px)").matches;
    setIsMobile(mobile);
    setQuery("");
    const currentIdx = options.findIndex((o) => o.value === value);
    setActiveIndex(currentIdx >= 0 ? currentIdx : 0);

    if (!mobile && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const estimatedHeight = layout === "grid" ? 260 : 320;
      setOpenUp(spaceBelow < estimatedHeight && rect.top > spaceBelow);
    } else {
      setOpenUp(false);
    }
    setOpen(true);
  };

  const selectOption = (optValue: string) => {
    onChange(optValue);
    closePicker();
    triggerRef.current?.focus();
  };

  // Sync native <dialog> for mobile bottom sheet
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && isMobile) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, isMobile]);

  // Focus search input when opening desktop popover
  useEffect(() => {
    if (open && !isMobile && searchable) {
      const id = window.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [open, isMobile, searchable]);

  // Safari fallback for <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const onClose = () => {
      setOpen(false);
      setQuery("");
    };
    dialog.addEventListener("close", onClose);

    const onClickFallback = (event: MouseEvent) => {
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
    dialog.addEventListener("click", onClickFallback);

    return () => {
      dialog.removeEventListener("close", onClose);
      dialog.removeEventListener("click", onClickFallback);
    };
  }, []);

  // Desktop outside-click & Escape close
  useEffect(() => {
    if (!open || isMobile) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        closePicker();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closePicker();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, isMobile]);

  const handleKeyboardNav = (e: React.KeyboardEvent) => {
    if (filtered.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = filtered[activeIndex];
      if (item) selectOption(item.value);
    }
  };

  const renderOptions = () => {
    if (filtered.length === 0) {
      return (
        <p className="px-3 py-5 text-center text-xs text-ink-muted">
          ไม่พบรายการที่ตรงกับคำค้นหา
        </p>
      );
    }

    if (layout === "grid") {
      const fullWidthItem = fullWidthOptionValue
        ? filtered.find((o) => o.value === fullWidthOptionValue)
        : undefined;
      const gridItems = fullWidthItem
        ? filtered.filter((o) => o.value !== fullWidthOptionValue)
        : filtered;

      return (
        <div role="listbox" id={listboxId} aria-label={ariaLabel} className="space-y-2 p-2.5">
          {fullWidthItem && (
            <button
              type="button"
              role="option"
              aria-selected={fullWidthItem.value === value}
              onClick={() => selectOption(fullWidthItem.value)}
              className={cn(
                "flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[2px] border px-3 text-xs font-semibold transition-colors",
                fullWidthItem.value === value
                  ? "border-ink bg-ink text-paper"
                  : "border-rule-strong bg-paper-alt text-ink hover:border-ink"
              )}
            >
              {fullWidthItem.label}
            </button>
          )}
          <div className="grid grid-cols-4 gap-1.5">
            {gridItems.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => selectOption(opt.value)}
                  className={cn(
                    "flex min-h-[44px] items-center justify-center rounded-[2px] border px-1.5 text-xs font-medium transition-colors",
                    isSelected
                      ? "border-stamp-red bg-stamp-red font-bold text-paper"
                      : "border-rule bg-paper text-ink hover:border-rule-strong hover:bg-paper-alt"
                  )}
                >
                  {opt.shortLabel ?? opt.label}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div
        role="listbox"
        id={listboxId}
        aria-label={ariaLabel}
        className="max-h-64 divide-y divide-rule overflow-y-auto"
      >
        {filtered.map((opt, idx) => {
          const isSelected = opt.value === value;
          const isActive = idx === activeIndex && !isMobile;
          return (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => selectOption(opt.value)}
              className={cn(
                "flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors",
                isSelected
                  ? "bg-paper-alt font-bold text-stamp-red"
                  : isActive
                  ? "bg-paper-alt text-ink"
                  : "bg-paper text-ink hover:bg-paper-alt"
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-mono tabular-nums">{opt.label}</span>
                  {opt.badge && (
                    <span className="shrink-0 rounded-[2px] border border-stamp-red px-1.5 py-0.5 text-[10px] font-semibold text-stamp-red">
                      {opt.badge}
                    </span>
                  )}
                </span>
                {opt.sublabel && (
                  <span className="mt-0.5 block truncate text-[11px] font-normal text-ink-muted">
                    {opt.sublabel}
                  </span>
                )}
              </span>
              {isSelected && <Check className="h-4 w-4 shrink-0 text-stamp-red" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div ref={wrapperRef} className={cn("relative inline-block", className)}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={() => (open ? closePicker() : openPicker())}
        className={cn(
          "inline-flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[2px] border border-rule-strong bg-paper px-3 font-mono text-xs font-semibold text-ink tabular-nums transition-colors hover:bg-paper-alt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ticket-green",
          buttonClassName
        )}
      >
        <span className="truncate">{selected?.label ?? "-"}</span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform",
            open && "rotate-180"
          )}
          aria-hidden="true"
        />
      </button>

      {/* Desktop anchored popover */}
      {open && !isMobile && (
        <div
          onKeyDown={handleKeyboardNav}
          className={cn(
            "absolute right-0 z-40 rounded-[2px] border border-ink bg-paper",
            layout === "grid" ? "w-72" : "min-w-[230px] max-w-[300px]",
            openUp ? "bottom-[calc(100%+4px)]" : "top-[calc(100%+4px)]"
          )}
        >
          {searchable && (
            <div className="flex items-center gap-2 border-b border-rule px-2.5 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-ink-muted"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setActiveIndex(0);
                    searchInputRef.current?.focus();
                  }}
                  aria-label="ล้างคำค้นหา"
                  className="text-ink-muted hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          {renderOptions()}
        </div>
      )}

      {/* Mobile native bottom sheet */}
      <dialog
        ref={dialogRef}
        {...({ closedby: "any" } as Record<string, string>)}
        aria-labelledby={titleId}
        className="bottom-sheet"
      >
        <div className="flex items-center justify-between border-b border-rule px-4 py-3">
          <h3 id={titleId} className="text-sm font-bold text-ink">
            {title ?? ariaLabel}
          </h3>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="ปิดตัวเลือก"
            className="inline-flex h-11 w-11 items-center justify-center rounded-[2px] border border-rule text-ink hover:bg-paper-alt"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {searchable && (
          <div className="flex items-center gap-2 border-b border-rule bg-paper-alt px-4 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="ล้างคำค้นหา"
                className="inline-flex h-8 w-8 items-center justify-center text-ink-muted"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        <div className="pb-6">{renderOptions()}</div>
      </dialog>
    </div>
  );
}
