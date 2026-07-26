"use client";

import { useEffect, useState } from "react";
import { Plus, Building2 } from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { Card, Button, Input, Badge } from "@/components/ui/core";
import { api } from "@/lib/api";

interface Tenant {
  id: string;
  name: string;
  slug: string;
  status: string;
  contactEmail: string;
  _count: { customers: number; users: number; routers: number };
}

const SAMPLE: Tenant[] = [
  { id: "1", name: "Demo Broadband Ltd", slug: "demo-isp", status: "ACTIVE", contactEmail: "ops@demo-isp.co.ke", _count: { customers: 1284, users: 6, routers: 3 } },
  { id: "2", name: "Rift Valley Hotspots", slug: "rift-valley", status: "TRIAL", contactEmail: "info@rvhotspots.co.ke", _count: { customers: 210, users: 2, routers: 1 } },
];

const TONE: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  ACTIVE: "success", TRIAL: "warning", SUSPENDED: "danger", CANCELLED: "neutral",
};

export default function TenantsPage() {
  const [tenants, setTenants] = useState<Tenant[]>(SAMPLE);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    api.get("/tenants").then(({ data }) => setTenants(data.data.length ? data.data : SAMPLE)).catch(() => undefined);
  }, []);

  return (
    <>
      <Topbar title="ISP Tenants" />
      <main className="space-y-6 p-6">
        <div className="flex justify-end">
          <Button onClick={() => setShowForm((v) => !v)}><Plus size={16} /> Onboard ISP</Button>
        </div>
        {showForm && <NewTenantForm onClose={() => setShowForm(false)} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {tenants.map((t) => (
            <Card key={t.id}>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-signal-500/10 p-2 text-signal-500"><Building2 size={18} /></div>
                  <div>
                    <p className="font-medium text-ink-900 dark:text-mist-50">{t.name}</p>
                    <p className="text-xs text-ink-600/50 dark:text-mist-200/40">{t.contactEmail}</p>
                  </div>
                </div>
                <Badge tone={TONE[t.status] ?? "neutral"}>{t.status}</Badge>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                <div><p className="tabular font-bold text-ink-900 dark:text-mist-50">{t._count.customers}</p><p className="text-ink-600/50 dark:text-mist-200/40">Customers</p></div>
                <div><p className="tabular font-bold text-ink-900 dark:text-mist-50">{t._count.users}</p><p className="text-ink-600/50 dark:text-mist-200/40">Staff</p></div>
                <div><p className="tabular font-bold text-ink-900 dark:text-mist-50">{t._count.routers}</p><p className="text-ink-600/50 dark:text-mist-200/40">Routers</p></div>
              </div>
            </Card>
          ))}
        </div>
      </main>
    </>
  );
}

function NewTenantForm({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ name: "", slug: "", contactEmail: "", contactPhone: "" });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await api.post("/tenants", form);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <h3 className="mb-4 font-display text-sm font-semibold text-ink-900 dark:text-mist-50">Onboard a new ISP</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Input placeholder="ISP name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input placeholder="slug (url-safe)" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
        <Input placeholder="Contact email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} />
        <Input placeholder="Contact phone" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} disabled={saving || !form.name || !form.slug}>{saving ? "Creating…" : "Create tenant"}</Button>
      </div>
    </Card>
  );
}
