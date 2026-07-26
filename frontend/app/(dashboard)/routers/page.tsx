"use client";

import { useEffect, useState } from "react";
import { Router as RouterIcon, Wifi, WifiOff, Plus, RefreshCw } from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { Card, Button, Input, Badge } from "@/components/ui/core";
import { api } from "@/lib/api";

interface RouterDevice {
  id: string;
  name: string;
  vendor: string;
  host: string;
  status: string;
  lastSeenAt?: string;
}

const SAMPLE: RouterDevice[] = [
  { id: "1", name: "Eldoret Estate — Block A", vendor: "MIKROTIK", host: "10.10.0.1", status: "ONLINE" },
  { id: "2", name: "Eldoret Estate — Block B", vendor: "MIKROTIK", host: "10.10.0.2", status: "OFFLINE" },
  { id: "3", name: "Cyber Café Main", vendor: "MIKROTIK", host: "10.20.0.1", status: "ONLINE" },
];

export default function RoutersPage() {
  const [routers, setRouters] = useState<RouterDevice[]>(SAMPLE);
  const [testing, setTesting] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    api.get("/routers").then(({ data }) => setRouters(data.data.length ? data.data : SAMPLE)).catch(() => undefined);
  }, []);

  const testConnection = async (id: string) => {
    setTesting(id);
    try {
      const { data } = await api.post(`/routers/${id}/test-connection`);
      setRouters((prev) => prev.map((r) => (r.id === id ? { ...r, status: data.data.ok ? "ONLINE" : "OFFLINE" } : r)));
    } finally {
      setTesting(null);
    }
  };

  return (
    <>
      <Topbar title="Routers & Network" />
      <main className="space-y-6 p-6">
        <div className="flex justify-end">
          <Button onClick={() => setShowForm((v) => !v)}><Plus size={16} /> Add router</Button>
        </div>
        {showForm && <NewRouterForm onClose={() => setShowForm(false)} onAdded={(r) => setRouters((prev) => [r, ...prev])} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {routers.map((r) => (
            <Card key={r.id}>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className={`rounded-lg p-2 ${r.status === "ONLINE" ? "bg-signal-500/10 text-signal-500" : "bg-danger/10 text-danger"}`}>
                    <RouterIcon size={18} />
                  </div>
                  <div>
                    <p className="font-medium text-ink-900 dark:text-mist-50">{r.name}</p>
                    <p className="font-mono text-xs text-ink-600/60 dark:text-mist-200/50">{r.host}</p>
                  </div>
                </div>
                <Badge tone={r.status === "ONLINE" ? "success" : "danger"}>
                  {r.status === "ONLINE" ? <Wifi size={12} className="mr-1 inline" /> : <WifiOff size={12} className="mr-1 inline" />}
                  {r.status}
                </Badge>
              </div>
              <Button size="sm" variant="outline" className="mt-4 w-full" onClick={() => testConnection(r.id)} disabled={testing === r.id}>
                <RefreshCw size={14} className={testing === r.id ? "animate-spin" : ""} />
                {testing === r.id ? "Testing…" : "Test connection"}
              </Button>
            </Card>
          ))}
        </div>
      </main>
    </>
  );
}

function NewRouterForm({ onClose, onAdded }: { onClose: () => void; onAdded: (r: RouterDevice) => void }) {
  const [form, setForm] = useState({ name: "", host: "", apiUsername: "admin", apiPassword: "" });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      const { data } = await api.post("/routers", { ...form, apiPort: 8728, vendor: "MIKROTIK" });
      onAdded({ id: data.data.id, name: data.data.name, vendor: data.data.vendor, host: data.data.host, status: "UNKNOWN" });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <h3 className="mb-4 font-display text-sm font-semibold text-ink-900 dark:text-mist-50">Connect a MikroTik router</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Input placeholder="Router name / label" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input placeholder="Host / IP address" value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} />
        <Input placeholder="API username" value={form.apiUsername} onChange={(e) => setForm({ ...form, apiUsername: e.target.value })} />
        <Input placeholder="API password" type="password" value={form.apiPassword} onChange={(e) => setForm({ ...form, apiPassword: e.target.value })} />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} disabled={saving || !form.name || !form.host}>{saving ? "Connecting…" : "Add router"}</Button>
      </div>
    </Card>
  );
}
