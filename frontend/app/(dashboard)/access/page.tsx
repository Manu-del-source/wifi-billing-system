"use client";
import { useEffect, useState } from "react";
import { Topbar } from "@/components/layout/topbar";
import { Card, Button, Select, Badge } from "@/components/ui/core";
import { api } from "@/lib/api";
import { formatDate, formatKes } from "@/lib/utils";

type Customer = {id: string; fullName: string; tenantId: string; status: string};
type RouterDevice = {id: string; name: string; pppLocalAddress?: string; pppRemotePool?: string; hotspotServer?: string; hotspotLoginUrl?: string};
type Plan = {id: string; name: string; authMode: string; price: string; deviceLimit: number; validityMinutes?: number; isActive: boolean};
type Account = {simulated?:boolean;renewalOnlyOnRouter?:boolean;id: string; username: string; mode: string; customer: {fullName: string}; router: {name: string}; package: {name: string; price: string}; expiresAt?: string; suspended: boolean; enabledOnRouter: boolean; eligible: boolean; syncError?: string; lastSyncedAt?: string};
type Credentials = {username: string; password: string};
const errorMessage = (e: unknown) => (e as {response?: {data?: {error?: string}}})?.response?.data?.error || "Request failed. Try again.";

export default function AccessPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [routers, setRouters] = useState<RouterDevice[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [form, setForm] = useState({customerId: "", routerId: "", packageId: "", mode: "PPPOE"});
  const [filter, setFilter] = useState("ALL");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const refresh = async () => { const r = await api.get("/access"); setAccounts(r.data.data); };
  useEffect(() => {
    refresh().catch(e => setError(errorMessage(e)));
    Promise.all([api.get("/customers?pageSize=100"), api.get("/routers"), api.get("/packages?active=true")])
      .then(([c, r, p]) => {setCustomers(c.data.data); setRouters(r.data.data); setPlans(p.data.data);})
      .catch(e => setError(errorMessage(e)));
    const timer = setInterval(() => refresh().catch(e => setError(errorMessage(e))), 15000);
    return () => clearInterval(timer);
  }, []);
  const create = async () => {
    setSaving(true); setError(""); setCredentials(null);
    try {
      const {data} = await api.post("/access", {...form, tenantId: customers.find(c => c.id === form.customerId)?.tenantId});
      setCredentials(data.data); await refresh();
    } catch (e) {setError(errorMessage(e));} finally {setSaving(false);}
  };
  const change = async (id: string, suspended: boolean) => {
    try {setError(""); await api.post(`/access/${id}/suspend`, {suspended}); await refresh();} catch (e) {setError(errorMessage(e));}
  };
  const reveal = async (id: string) => {
    try {setError(""); const {data} = await api.post(`/access/${id}/credentials`); setCredentials(data.data);} catch(e) {setError(errorMessage(e));}
  };
  return <>
    <Topbar title="Subscriber connections" />
    <main className="space-y-5 p-4 sm:p-6">
      <Card>
        <h2 className="mb-4 font-display text-lg font-semibold">New connection</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-sm">Connection type<Select className="w-full" value={form.mode} onChange={e => setForm({...form, mode: e.target.value, packageId: "", routerId: ""})}><option value="PPPOE">PPPoE · fixed fibre</option><option value="HOTSPOT">Hotspot · captive portal</option></Select></label>
          <label className="space-y-1 text-sm">Customer<Select className="w-full" value={form.customerId} onChange={e => setForm({...form, customerId: e.target.value})}><option value="">Select customer</option>{customers.map(c => <option key={c.id} value={c.id}>{c.fullName} ({c.status})</option>)}</Select></label>
          <label className="space-y-1 text-sm">Router<Select className="w-full" value={form.routerId} onChange={e => setForm({...form, routerId: e.target.value})}><option value="">Select router</option>{routers.filter(r => form.mode === "PPPOE" ? r.pppLocalAddress && r.pppRemotePool : r.hotspotServer && r.hotspotLoginUrl).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></label>
          <label className="space-y-1 text-sm">Package<Select className="w-full" value={form.packageId} onChange={e => setForm({...form, packageId: e.target.value})}><option value="">Select package</option>{plans.filter(p => (p.authMode === form.mode || p.authMode === "BOTH") && p.validityMinutes && (form.mode !== "PPPOE" || p.deviceLimit === 1)).map(p => <option key={p.id} value={p.id}>{p.name} · {formatKes(p.price)}</option>)}</Select></label>
        </div>
        <div className="mt-4 flex justify-end"><Button disabled={saving || !form.customerId || !form.routerId || !form.packageId} onClick={create}>{saving ? "Creating…" : "Create connection"}</Button></div>
        <p className="mt-2 text-xs opacity-75">Activate the customer, then record a payment in Payments. New connections start disabled.</p>
      </Card>
      {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}
      {credentials && <Card>
        <div className="flex items-center justify-between"><h2 className="font-semibold">Network credentials</h2><Button variant="ghost" onClick={() => setCredentials(null)}>Hide</Button></div>
        <dl className="mt-3 space-y-2 text-sm"><dt>Username</dt><dd className="break-all font-mono">{credentials.username}</dd><dt>Password</dt><dd className="break-all font-mono">{credentials.password}</dd></dl>
        <p className="mt-3 text-xs opacity-75">Share privately with the subscriber. These are not dashboard login credentials.</p>
      </Card>}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">Connections</h2>
          <div className="flex gap-2"><Select value={filter} onChange={e => setFilter(e.target.value)}><option value="ALL">All types</option><option>PPPOE</option><option>HOTSPOT</option></Select><Button variant="outline" onClick={() => refresh().catch(e => setError(errorMessage(e)))}>Refresh</Button></div>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-xs opacity-60"><th className="p-2">Subscriber</th><th>Connection</th><th>Plan / expiry</th><th>Access status</th><th>Actions</th></tr></thead><tbody>
          {accounts.filter(a => filter === "ALL" || a.mode === filter).map(a => <tr key={a.id} className="border-t border-mist-200 dark:border-ink-700">
            <td className="p-2 py-4"><p className="font-medium">{a.customer.fullName}</p><p className="font-mono text-xs opacity-60">{a.username}</p></td>
            <td><Badge>{a.mode}</Badge><p className="mt-1 text-xs">{a.router.name}</p></td>
            <td>{a.package.name}<p className="text-xs opacity-70">{a.expiresAt ? formatDate(a.expiresAt) : "Not paid"}</p></td>
            <td><Badge tone={a.syncError ? "danger" : a.eligible && a.enabledOnRouter ? "success" : "warning"}>{a.syncError ? "Sync failed" : a.eligible ? a.enabledOnRouter ? (a.simulated ? "Simulated enabled" : "Enabled") : "Provisioning" : a.enabledOnRouter ? "Disabling" : a.suspended ? "Suspended" : a.renewalOnlyOnRouter ? "Renewal access only" : "Inactive"}</Badge>{a.syncError && <p className="max-w-44 text-xs text-danger">{a.syncError}</p>}</td>
            <td><div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" onClick={() => reveal(a.id)}>Credentials</Button><Button size="sm" variant="outline" onClick={() => change(a.id, !a.suspended)}>{a.suspended ? "Resume" : "Suspend"}</Button></div></td>
          </tr>)}
        </tbody></table>{!accounts.length && <p className="py-8 text-center text-sm opacity-60">No subscriber connections yet.</p>}</div>
      </Card>
    </main>
  </>;
}
