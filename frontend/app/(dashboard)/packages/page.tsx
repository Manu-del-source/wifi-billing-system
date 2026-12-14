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
  authMode: string;
  price: string | number;
  validityMinutes?: number;
  isUnlimited: boolean;
  dataCapMb?: number;
  downloadSpeedKbps?: number;
  uploadSpeedKbps?: number;
  deviceLimit: number;
  isActive: boolean;
}

export default function PackagesPage() {
  const [packages, setPackages] = useState<Pkg[]>([]);
  const [showForm, setShowForm] = useState(false);

  const [error, setError] = useState("");
  const refresh = () => api.get("/packages").then(({data}) => setPackages(data.data)).catch(() => setError("Unable to load packages"));
  useEffect(() => {void refresh();}, []);

  return (
    <>
      <Topbar title="Internet Packages" />
      <main className="space-y-6 p-6">
        <div className="flex justify-end">
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus size={16} /> New package
          </Button>
        </div>

        {error && <p role="alert" className="text-danger">{error}</p>}
        {showForm && <NewPackageForm onClose={() => {setShowForm(false); void refresh();}} />}
        {!packages.length && <p className="text-sm opacity-70">No packages created yet.</p>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {packages.map((p) => (
            <Card key={p.id} className="flex flex-col">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-ink-900 dark:text-mist-50">{p.name}</h3>
                  <Badge tone="neutral" className="mt-1">{p.type.replace("_", " ")} · {p.authMode}</Badge>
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
                    {(p.downloadSpeedKbps / 1000).toFixed(1)} Mbps ↓ / {((p.uploadSpeedKbps ?? 0) / 1000).toFixed(1)} Mbps ↑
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
    name: "", type: "DAILY", authMode: "HOTSPOT", price: "", validityMinutes: "", downloadSpeedKbps: "", uploadSpeedKbps: "", deviceLimit: "1", isUnlimited: true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setSaving(true);
    try {
      await api.post("/packages", {
        name: form.name,
        type: form.type,
        authMode: form.authMode,
        price: Number(form.price),
        validityMinutes: form.validityMinutes ? Number(form.validityMinutes) : undefined,
        downloadSpeedKbps: form.downloadSpeedKbps ? Number(form.downloadSpeedKbps) : undefined,
        uploadSpeedKbps: form.uploadSpeedKbps ? Number(form.uploadSpeedKbps) : undefined,
        deviceLimit: Number(form.deviceLimit),
        isUnlimited: form.isUnlimited,
      });
      onClose();
    } catch (e) {
      setError((e as {response?: {data?: {error?: string}}})?.response?.data?.error || "Could not create package");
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
          {["HOURLY", "DAILY", "WEEKLY", "MONTHLY", "TIME_BASED", "UNLIMITED", "CUSTOM"].map((t) => (
            <option key={t} value={t}>{t.replace("_", " ")}</option>
          ))}
        </Select>
        <Select value={form.authMode} onChange={e => setForm({...form, authMode: e.target.value, deviceLimit: e.target.value === "HOTSPOT" ? form.deviceLimit : "1"})}>
          <option value="HOTSPOT">Hotspot</option><option value="PPPOE">PPPoE</option><option value="BOTH">Both</option>
        </Select>
        <Input placeholder="Price (KES)" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        <Input placeholder="Validity (minutes)" type="number" value={form.validityMinutes} onChange={(e) => setForm({ ...form, validityMinutes: e.target.value })} />
        <Input placeholder="Download speed (Kbps)" type="number" value={form.downloadSpeedKbps} onChange={(e) => setForm({ ...form, downloadSpeedKbps: e.target.value })} />
        <Input placeholder="Upload speed (Kbps)" type="number" value={form.uploadSpeedKbps} onChange={(e) => setForm({ ...form, uploadSpeedKbps: e.target.value })} />
        <Input disabled={form.authMode !== "HOTSPOT"} placeholder="Simultaneous connections" type="number" value={form.deviceLimit} onChange={(e) => setForm({ ...form, deviceLimit: e.target.value })} />
        <label className="flex items-center gap-2 text-sm text-ink-700 dark:text-mist-200/80">
          <input type="checkbox" checked={form.isUnlimited} onChange={(e) => setForm({ ...form, isUnlimited: e.target.checked })} />
          Unlimited data
        </label>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} disabled={saving || !form.name || !form.price || Number(form.validityMinutes) <= 0 || Number(form.downloadSpeedKbps) <= 0 || Number(form.uploadSpeedKbps) <= 0}>{saving ? "Saving…" : "Create package"}</Button>
      </div>
    </Card>
  );
}
