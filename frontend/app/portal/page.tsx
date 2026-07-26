"use client";

import { useState } from "react";
import { Wifi, Clock, Database, Receipt } from "lucide-react";
import { Card, Button } from "@/components/ui/core";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { formatKes } from "@/lib/utils";

const HISTORY = [
  { id: "1", package: "Monthly Unlimited", amount: 1500, date: "2026-07-01", receipt: "RJ2K9F8A1B" },
  { id: "2", package: "Monthly Unlimited", amount: 1500, date: "2026-06-01", receipt: "RJ2K8B7C2D" },
];

export default function CustomerPortalPage() {
  const [usagePercent] = useState(62);

  return (
    <div className="min-h-screen bg-signal-mesh bg-mist-50 dark:bg-ink-900">
      <header className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-signal-500 text-ink-950"><Wifi size={16} /></div>
          <span className="font-display font-bold text-ink-900 dark:text-mist-50">My Account</span>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-5 pb-10">
        <Card className="text-center">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-600/60 dark:text-mist-200/50">Current plan</p>
          <h2 className="mt-1 font-display text-2xl font-bold text-ink-900 dark:text-mist-50">Monthly Unlimited</h2>
          <p className="mt-1 text-sm text-signal-600 dark:text-signal-300">Active · expires in 18 days</p>

          <div className="mx-auto mt-5 h-2 max-w-sm overflow-hidden rounded-full bg-mist-200 dark:bg-ink-700">
            <div className="h-full rounded-full bg-signal-500" style={{ width: `${usagePercent}%` }} />
          </div>
          <p className="mt-2 text-xs text-ink-600/60 dark:text-mist-200/50">{usagePercent}% of billing cycle elapsed</p>

          <Button className="mt-5" size="lg">Renew now</Button>
        </Card>

        <div className="grid grid-cols-2 gap-4">
          <Card className="flex items-center gap-3">
            <div className="rounded-lg bg-indigo/10 p-2 text-indigo"><Clock size={18} /></div>
            <div>
              <p className="text-xs text-ink-600/60 dark:text-mist-200/50">Devices connected</p>
              <p className="font-display text-lg font-bold text-ink-900 dark:text-mist-50">2 / 3</p>
            </div>
          </Card>
          <Card className="flex items-center gap-3">
            <div className="rounded-lg bg-amber/10 p-2 text-amber"><Database size={18} /></div>
            <div>
              <p className="text-xs text-ink-600/60 dark:text-mist-200/50">Data used</p>
              <p className="font-display text-lg font-bold text-ink-900 dark:text-mist-50">Unlimited</p>
            </div>
          </Card>
        </div>

        <Card>
          <h3 className="mb-4 flex items-center gap-2 font-display text-sm font-semibold text-ink-900 dark:text-mist-50">
            <Receipt size={16} className="text-signal-500" /> Payment history
          </h3>
          <ul className="divide-y divide-mist-200/70 dark:divide-ink-700/70">
            {HISTORY.map((h) => (
              <li key={h.id} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <p className="font-medium text-ink-900 dark:text-mist-50">{h.package}</p>
                  <p className="font-mono text-xs text-ink-600/50 dark:text-mist-200/40">{h.receipt}</p>
                </div>
                <div className="text-right">
                  <p className="tabular font-medium">{formatKes(h.amount)}</p>
                  <p className="text-xs text-ink-600/50 dark:text-mist-200/40">{h.date}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </main>
    </div>
  );
}
