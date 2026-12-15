"use client";

import { Bell, Search } from "lucide-react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Input } from "@/components/ui/core";
import { MobileNavigation } from "./sidebar";

export function Topbar({ title }: { title: string }) {
  return (
    <header className="sticky top-0 z-10 flex min-h-[4rem] items-center justify-between gap-2 border-b border-mist-200 bg-mist-50/80 px-3 py-2 backdrop-blur-xl sm:gap-4 sm:px-6 dark:border-ink-700 dark:bg-ink-900/80">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <MobileNavigation />
        <h1 className="min-w-0 break-words font-display text-sm font-bold leading-tight text-ink-900 dark:text-mist-50 sm:text-lg">{title}</h1>
        <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-signal-500/10 sm:flex px-2.5 py-1 text-xs font-medium text-signal-600 dark:text-signal-300">
          <span className="signal-dot" />
          Live
        </span>
      </div>

      <div className="hidden min-w-0 max-w-sm flex-1 items-center gap-2 xl:flex">
        <div className="relative w-full">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-600/40 dark:text-mist-200/40" />
          <Input placeholder="Search customers, vouchers, receipts…" className="pl-9" />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <button aria-label="Notifications" className="relative flex h-9 w-9 items-center justify-center rounded-full border border-mist-200 bg-white/60 text-ink-700 hover:bg-white dark:border-ink-600 dark:bg-ink-800/60 dark:text-mist-100 dark:hover:bg-ink-700">
          <Bell size={16} />
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-amber" />
        </button>
        <ThemeToggle />
        <div className="hidden h-8 w-8 rounded-full bg-gradient-to-br sm:block from-signal-500 to-indigo" />
      </div>
    </header>
  );
}
