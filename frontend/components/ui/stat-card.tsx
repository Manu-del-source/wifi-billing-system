"use client";

import { motion } from "framer-motion";
import { LucideIcon } from "lucide-react";
import { Card } from "./core";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string;
  delta?: string;
  deltaTone?: "up" | "down" | "neutral";
  icon: LucideIcon;
  accent?: "signal" | "indigo" | "amber";
}

const accentStyles = {
  signal: "text-signal-500 bg-signal-500/10",
  indigo: "text-indigo bg-indigo/10",
  amber: "text-amber bg-amber/10",
};

export function StatCard({ label, value, delta, deltaTone = "neutral", icon: Icon, accent = "signal" }: StatCardProps) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      <Card className="relative overflow-hidden">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-ink-600/70 dark:text-mist-200/60">{label}</p>
            <p className="mt-2 font-display text-2xl font-bold tabular text-ink-900 dark:text-mist-50">{value}</p>
            {delta && (
              <p
                className={cn(
                  "mt-1 text-xs font-medium",
                  deltaTone === "up" && "text-signal-600 dark:text-signal-300",
                  deltaTone === "down" && "text-danger",
                  deltaTone === "neutral" && "text-ink-600/60 dark:text-mist-200/50"
                )}
              >
                {delta}
              </p>
            )}
          </div>
          <div className={cn("rounded-xl p-2.5", accentStyles[accent])}>
            <Icon size={20} />
          </div>
        </div>
      </Card>
    </motion.div>
  );
}
