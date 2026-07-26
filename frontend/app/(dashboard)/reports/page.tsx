"use client";

import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { Card, Button, Select } from "@/components/ui/core";
import { api } from "@/lib/api";

const REPORTS = [
  { key: "payments", label: "Payments report" },
  { key: "customers", label: "Customers report" },
];

export default function ReportsPage() {
  const [range, setRange] = useState("30d");

  const download = async (type: string) => {
    const res = await api.get(`/reports/export?type=${type}`, { responseType: "blob" });
    const url = URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${type}-report.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Topbar title="Reports" />
      <main className="space-y-6 p-6">
        <div className="flex justify-end">
          <Select value={range} onChange={(e) => setRange(e.target.value)}>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="365d">Last 12 months</option>
          </Select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {REPORTS.map((r) => (
            <Card key={r.key} className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-indigo/10 p-2 text-indigo"><FileSpreadsheet size={18} /></div>
                <p className="font-medium text-ink-900 dark:text-mist-50">{r.label}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => download(r.key)}>
                <Download size={14} /> CSV
              </Button>
            </Card>
          ))}
        </div>

        <Card>
          <p className="text-sm text-ink-600/70 dark:text-mist-200/60">
            Daily, weekly, monthly, and annual sales summaries, revenue by branch, active/online users, and
            technician performance all pull from the same <code className="font-mono text-xs">/api/reports/*</code>{" "}
            endpoints — this page is a thin viewer over that API so new report types are just new cards.
          </p>
        </Card>
      </main>
    </>
  );
}
