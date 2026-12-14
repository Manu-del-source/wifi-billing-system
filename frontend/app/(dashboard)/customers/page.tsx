"use client";

import { useEffect, useState } from "react";
import { Plus, Search, MapPin } from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/core";
import { Button, Input, Select, Badge } from "@/components/ui/core";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface Customer {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  status: string;
  createdAt: string;
  subscriptions: Array<{ package: { name: string } }>;
}

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  ACTIVE: "success",
  PENDING_KYC: "warning",
  SUSPENDED: "danger",
  INACTIVE: "neutral",
  BLACKLISTED: "danger",
};

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (status) params.set("status", status);
    api
      .get(`/customers?${params.toString()}`)
      .then(({ data }) => setCustomers(data.data))
      .catch(() => setError("Could not load customers"));
  }, [query, status, revision]);

  return (
    <>
      <Topbar title="Customers" />
      <main className="space-y-6 p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 gap-3">
            <div className="relative max-w-xs flex-1">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-600/40 dark:text-mist-200/40" />
              <Input placeholder="Search name, phone, ID…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
            </div>
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PENDING_KYC">Pending KYC</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="INACTIVE">Inactive</option>
              <option value="BLACKLISTED">Blacklisted</option>
            </Select>
          </div>
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus size={16} /> Register customer
          </Button>
        </div>

        {error && <p role="alert" className="text-danger">{error}</p>}
        {showForm && <NewCustomerForm onClose={() => {setShowForm(false); setRevision(v=>v+1);}} />}

        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-ink-600/60 dark:text-mist-200/50">
                  <th className="pb-3 font-medium">Name</th>
                  <th className="pb-3 font-medium">Phone</th>
                  <th className="pb-3 font-medium">Package</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">Registered</th><th>Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-mist-200/70 dark:divide-ink-700/70">
                {customers.map((c) => (
                  <tr key={c.id} className="cursor-pointer hover:bg-mist-100/60 dark:hover:bg-ink-800/40">
                    <td className="py-3">
                      <p className="font-medium text-ink-900 dark:text-mist-50">{c.fullName}</p>
                      {c.email && <p className="text-xs text-ink-600/50 dark:text-mist-200/40">{c.email}</p>}
                    </td>
                    <td className="py-3 tabular">{c.phone}</td>
                    <td className="py-3">{c.subscriptions[0]?.package.name ?? <span className="text-ink-600/40">No active package</span>}</td>
                    <td className="py-3">
                      <Badge tone={STATUS_TONE[c.status] ?? "neutral"}>{c.status.replace("_", " ")}</Badge>
                    </td>
                    <td className="py-3 text-ink-600/60 dark:text-mist-200/50">{formatDate(c.createdAt)}</td>
                    <td><Select aria-label="Change customer status" value={c.status} onChange={async e => {
                      try {await api.post(`/customers/${c.id}/status`, {status:e.target.value}); setRevision(v=>v+1);}
                      catch {setError("Unable to change customer status");}
                    }}>{Object.keys(STATUS_TONE).map(status=><option key={status} value={status}>{status}</option>)}</Select></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </main>
    </>
  );
}

function NewCustomerForm({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ fullName: "", phone: "", email: "", identityDocNo: "", address: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setSaving(true);
    try {
      await api.post("/customers", {...form, email: form.email || undefined});
      onClose();
    } catch {
      setError("Unable to save customer. Check the entered information.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <h3 className="mb-4 font-display text-sm font-semibold text-ink-900 dark:text-mist-50">Register a new customer</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input placeholder="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
        <Input placeholder="Phone (2547XXXXXXXX)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <Input placeholder="Email (optional)" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Input placeholder="National ID / Passport No." value={form.identityDocNo} onChange={(e) => setForm({ ...form, identityDocNo: e.target.value })} />
        <div className="relative sm:col-span-2">
          <MapPin size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-600/40 dark:text-mist-200/40" />
          <Input placeholder="Address / estate / location" className="pl-9" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} disabled={saving || !form.fullName || !form.phone}>
          {saving ? "Saving…" : "Save customer"}
        </Button>
      </div>
    </Card>
  );
}
