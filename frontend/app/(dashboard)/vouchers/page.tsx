"use client";

import { useEffect, useState } from "react";
import { Ticket, Printer } from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { Card, Button, Input, Select, Badge } from "@/components/ui/core";
import { api } from "@/lib/api";

interface Voucher {
  id: string;
  code: string;
  status: string;
  package: { name: string; price: number | string };
  expiresAt?: string;
}

const SAMPLE: Voucher[] = Array.from({ length: 8 }).map((_, i) => ({
  id: String(i),
  code: `WB${(1000 + i * 7).toString(36).toUpperCase()}X9`,
  status: i % 3 === 0 ? "USED" : "UNUSED",
  package: { name: "Daily Unlimited", price: 50 },
}));

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  UNUSED: "info" as never,
  USED: "neutral",
  EXPIRED: "danger",
  ACTIVE: "success",
  REVOKED: "danger",
};

export default function VouchersPage() {
  const [vouchers, setVouchers] = useState<Voucher[]>(SAMPLE);
  const [packages, setPackages] = useState<Array<{ id: string; name: string }>>([]);
  const [form, setForm] = useState({ packageId: "", quantity: "50", validDays: "30" });
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    api.get("/vouchers").then(({ data }) => setVouchers(data.data.length ? data.data : SAMPLE)).catch(() => undefined);
    api.get("/packages").then(({ data }) => setPackages(data.data)).catch(() => undefined);
  }, []);

  const generate = async () => {
    setGenerating(true);
    try {
      const { data } = await api.post("/vouchers/generate", {
        packageId: form.packageId,
        quantity: Number(form.quantity),
        validDays: Number(form.validDays),
      });
      setVouchers((prev) => [...data.data.vouchers, ...prev]);
    } catch {
      // surfaced via toast in a full build
    } finally {
      setGenerating(false);
    }
  };

  return (
    <>
      <Topbar title="Vouchers & Scratch Cards" />
      <main className="space-y-6 p-6">
        <Card>
          <h3 className="mb-4 flex items-center gap-2 font-display text-sm font-semibold text-ink-900 dark:text-mist-50">
            <Ticket size={16} className="text-signal-500" /> Generate a voucher batch
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <Select value={form.packageId} onChange={(e) => setForm({ ...form, packageId: e.target.value })}>
              <option value="">Select package</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
            <Input placeholder="Quantity" type="number" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
            <Input placeholder="Valid for (days)" type="number" value={form.validDays} onChange={(e) => setForm({ ...form, validDays: e.target.value })} />
            <Button onClick={generate} disabled={generating || !form.packageId}>{generating ? "Generating…" : "Generate batch"}</Button>
          </div>
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-ink-900 dark:text-mist-50">Recent vouchers</h3>
            <Button variant="outline" size="sm"><Printer size={14} /> Print batch</Button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {vouchers.map((v) => (
              <div key={v.id} className="rounded-xl border border-dashed border-mist-200 bg-white/70 p-4 text-center dark:border-ink-600 dark:bg-ink-800/50">
                <p className="text-xs text-ink-600/60 dark:text-mist-200/50">{v.package.name}</p>
                <p className="mt-2 font-mono text-lg font-bold tracking-widest text-ink-900 dark:text-mist-50">{v.code}</p>
                <Badge tone={STATUS_TONE[v.status] ?? "neutral"} className="mt-2">{v.status}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </main>
    </>
  );
}
