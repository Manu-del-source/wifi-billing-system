"use client";

import { useEffect, useState } from "react";
import { Plus, Gauge, Clock, Database, Smartphone } from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { Card, Button, Input, Select, Badge } from "@/components/ui/core";
import { api } from "@/lib/api";
import { formatKes } from "@/lib/utils";

interface Pkg {
  id: string;
  name: string;
  type: string;
  price: string | number;
  validityMinutes?: number;
  isUnlimited: boolean;
  dataCapMb?: number;
  downloadSpeedKbps?: number;
  uploadSpeedKbps?: number;
  deviceLimit: number;
  isActive: boolean;
}

const SAMPLE: Pkg[] = [
  { id: "1", name: "1 Hour Hotspot", type: "HOURLY", price: 10, validityMinutes: 60, isUnlimited: false, downloadSpeedKbps: 4096, uploadSpeedKbps: 2048, deviceLimit: 1, isActive: true },
  { id: "2", name: "Daily Unlimited", type: "DAILY", price: 50, validityMinutes: 1440, isUnlimited: true, downloadSpeedKbps: 8192, uploadSpeedKbps: 4096, deviceLimit: 2, isActive: true },
  { id: "3", name: "Weekly Bundle", type: "WEEKLY", price: 250, validityMinutes: 10080, isUnlimited: false, dataCapMb: 20000, downloadSpeedKbps: 10240, uploadSpeedKbps: 5120, deviceLimit: 2, isActive: true },
  { id: "4", name: "Monthly Unlimited", type: "MONTHLY", price: 1500, validityMinutes: 43200, isUnlimited: true, downloadSpeedKbps: 20480, uploadSpeedKbps: 10240, deviceLimit: 3, isActive: true },
];

export default function PackagesPage() {
  const [packages, setPackages] = useState<Pkg[]>(SAMPLE);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    api.get("/packages").then(({ data }) => setPackages(data.data.length ? data.data : SAMPLE)).catch(() => undefined);
  }, []);

  return (
    <>
      <Topbar title="Internet Packages" />
      <main className="space-y-6 p-6">
        <div className="flex justify-end">
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus size={16} /> New package
          </Button>
        </div>

        {showForm && <NewPackageForm onClose={() => setShowForm(false)} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {packages.map((p) => (
            <Card key={p.id} className="flex flex-col">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-ink-900 dark:text-mist-50">{p.name}</h3>
                  <Badge tone="neutral" className="mt-1">{p.type.replace("_", " ")}</Badge>
                </div>
                <p className="font-display text-xl font-bold text-signal-600 dark:text-signal-300">{formatKes(p.price)}</p>
              </div>

              <ul className="mt-4 space-y-2 text-sm text-ink-700 dark:text-mist-200/80">
                {p.validityMinutes && (
                  <li className="flex items-center gap-2"><Clock size={14} className="text-ink-600/50" /> {(p.validityMinutes / 60).toFixed(p.validityMinutes % 60 ? 1 : 0)} hours validity</li>
                )}
                <li className="flex items-center gap-2">
                  <Database size={14} className="text-ink-600/50" />
                  {p.isUnlimited ? "Unlimited data" : p.dataCapMb ? `${(p.dataCapMb / 1000).toFixed(1)} GB cap` : "—"}
                </li>
                {p.downloadSpeedKbps && (
                  <li className="flex items-center gap-2">
                    <Gauge size={14} className="text-ink-600/50" />
                    {(p.downloadSpeedKbps / 1024).toFixed(1)} Mbps ↓ / {((p.uploadSpeedKbps ?? 0) / 1024).toFixed(1)} Mbps ↑
                  </li>
                )}
                <li className="flex items-center gap-2"><Smartphone size={14} className="text-ink-600/50" /> {p.deviceLimit} device{p.deviceLimit > 1 ? "s" : ""} per account</li>
              </ul>
            </Card>
          ))}
        </div>
      </main>
    </>
  );
}

function NewPackageForm({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({
    name: "", type: "DAILY", price: "", validityMinutes: "", downloadSpeedKbps: "", uploadSpeedKbps: "", deviceLimit: "1", isUnlimited: true,
  });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await api.post("/packages", {
        name: form.name,
        type: form.type,
        authMode: "HOTSPOT",
        price: Number(form.price),
        validityMinutes: form.validityMinutes ? Number(form.validityMinutes) : undefined,
        downloadSpeedKbps: form.downloadSpeedKbps ? Number(form.downloadSpeedKbps) : undefined,
        uploadSpeedKbps: form.uploadSpeedKbps ? Number(form.uploadSpeedKbps) : undefined,
        deviceLimit: Number(form.deviceLimit),
        isUnlimited: form.isUnlimited,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <h3 className="mb-4 font-display text-sm font-semibold text-ink-900 dark:text-mist-50">Create a package</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Input placeholder="Package name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
          {["HOURLY", "DAILY", "WEEKLY", "MONTHLY", "NIGHT_BUNDLE", "TIME_BASED", "DATA_BASED", "UNLIMITED", "CUSTOM"].map((t) => (
            <option key={t} value={t}>{t.replace("_", " ")}</option>
          ))}
        </Select>
        <Input placeholder="Price (KES)" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        <Input placeholder="Validity (minutes)" type="number" value={form.validityMinutes} onChange={(e) => setForm({ ...form, validityMinutes: e.target.value })} />
        <Input placeholder="Download speed (Kbps)" type="number" value={form.downloadSpeedKbps} onChange={(e) => setForm({ ...form, downloadSpeedKbps: e.target.value })} />
        <Input placeholder="Upload speed (Kbps)" type="number" value={form.uploadSpeedKbps} onChange={(e) => setForm({ ...form, uploadSpeedKbps: e.target.value })} />
        <Input placeholder="Device limit" type="number" value={form.deviceLimit} onChange={(e) => setForm({ ...form, deviceLimit: e.target.value })} />
        <label className="flex items-center gap-2 text-sm text-ink-700 dark:text-mist-200/80">
          <input type="checkbox" checked={form.isUnlimited} onChange={(e) => setForm({ ...form, isUnlimited: e.target.checked })} />
          Unlimited data
        </label>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} disabled={saving || !form.name || !form.price}>{saving ? "Saving…" : "Create package"}</Button>
      </div>
    </Card>
  );
}
