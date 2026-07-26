"use client";

import { Bell, Search } from "lucide-react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Input } from "@/components/ui/core";

export function Topbar({ title }: { title: string }) {
  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-mist-200 bg-mist-50/80 px-6 backdrop-blur-xl dark:border-ink-700 dark:bg-ink-900/80">
      <div className="flex items-center gap-3">
        <h1 className="font-display text-lg font-bold text-ink-900 dark:text-mist-50">{title}</h1>
        <span className="flex items-center gap-1.5 rounded-full bg-signal-500/10 px-2.5 py-1 text-xs font-medium text-signal-600 dark:text-signal-300">
          <span className="signal-dot" />
          Live
        </span>
      </div>

      <div className="hidden max-w-sm flex-1 items-center gap-2 md:flex">
        <div className="relative w-full">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-600/40 dark:text-mist-200/40" />
          <Input placeholder="Search customers, vouchers, receipts…" className="pl-9" />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button className="relative flex h-9 w-9 items-center justify-center rounded-full border border-mist-200 bg-white/60 text-ink-700 hover:bg-white dark:border-ink-600 dark:bg-ink-800/60 dark:text-mist-100 dark:hover:bg-ink-700">
          <Bell size={16} />
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-amber" />
        </button>
        <ThemeToggle />
        <div className="h-8 w-8 rounded-full bg-gradient-to-br from-signal-500 to-indigo" />
      </div>
    </header>
  );
}
