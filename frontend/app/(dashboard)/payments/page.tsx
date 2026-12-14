"use client";
import { useEffect, useState } from "react";
import { Topbar } from "@/components/layout/topbar";
import { Card, Button, Input, Select, Badge } from "@/components/ui/core";
import { api } from "@/lib/api";
import { formatKes, formatDate } from "@/lib/utils";
type Account = {id: string; mode: string; customer: {fullName: string}; username: string; package: {name: string; price: string}};
type Payment = {id: string; customer?: {fullName: string}; accessAccount?: {mode: string; username: string}; amount: string; method: string; status: string; createdAt: string};
const errorMessage = (e: unknown) => (e as {response?: {data?: {error?: string}}})?.response?.data?.error || "Request failed. Try again.";

export default function PaymentsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [form, setForm] = useState({accountId: "", method: "PAYSTACK", email: "", phone: "", narration: ""});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const refresh = async () => {const {data} = await api.get("/payments"); setPayments(data.data);};
  useEffect(() => {
    refresh().catch(e => setError(errorMessage(e)));
    api.get("/access").then(({data}) => setAccounts(data.data)).catch(e => setError(errorMessage(e)));
    const timer = setInterval(() => refresh().catch(e => setError(errorMessage(e))), 15000);
    return () => clearInterval(timer);
  }, []);
  const submit = async () => {
    setBusy(true); setError(""); setMessage("");
    try {
      if (form.method === "PAYSTACK") {
        const {data} = await api.post("/payments/paystack/checkout", {accountId:form.accountId,email:form.email});
        window.location.assign(data.data.authorizationUrl);
        return;
      } else if (form.method === "MPESA_STK") {
        await api.post("/payments/mpesa/stk-push", {accountId: form.accountId, phone: form.phone});
        setMessage("STK request sent. Payment must be verified by M-Pesa before access is enabled.");
      } else {
        await api.post("/payments/manual", {accountId: form.accountId, method: form.method, narration: form.narration});
        setMessage("Payment recorded. An admin must approve it after confirming funds.");
      }
      await refresh();
    } catch (e) {setError(errorMessage(e));} finally {setBusy(false);}
  };
  const approve = async (id: string) => {
    if (!window.confirm("Approve this payment only after confirming the funds were received.")) return;
    setBusy(true); setError(""); setMessage("");
    try {await api.post(`/payments/${id}/approve`); setMessage("Payment approved. Router activation is queued."); await refresh();} catch (e) {setError(errorMessage(e));} finally {setBusy(false);}
  };
  const account = accounts.find(a => a.id === form.accountId);
  return <><Topbar title="Payments" /><main className="space-y-5 p-4 sm:p-6">
    <Card><h2 className="mb-4 font-display text-lg font-semibold">Bill or renew a connection</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-sm">Subscriber connection<Select value={form.accountId} className="w-full" onChange={e => setForm({...form, accountId:e.target.value})}><option value="">Select connection</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.customer.fullName} · {a.mode} · {a.username}</option>)}</Select></label>
        <label className="space-y-1 text-sm">Method<Select className="w-full" value={form.method} onChange={e => setForm({...form, method:e.target.value})}><option value="PAYSTACK">Paystack checkout</option><option value="MPESA_STK">M-Pesa STK</option><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option><option value="MANUAL">Manual</option></Select></label>
        {form.method === "PAYSTACK" ? <label className="space-y-1 text-sm">Customer email<Input type="email" value={form.email} placeholder="name@example.com" onChange={e=>setForm({...form,email:e.target.value})}/></label> : form.method === "MPESA_STK" ? <label className="space-y-1 text-sm">Phone number<Input value={form.phone} placeholder="07XX XXX XXX" onChange={e=>setForm({...form, phone:e.target.value})}/></label> : <label className="space-y-1 text-sm">Reference / note<Input value={form.narration} onChange={e=>setForm({...form, narration:e.target.value})}/></label>}
        <div className="flex items-end"><Button className="w-full" disabled={busy || !account || (form.method === "MPESA_STK" && !form.phone) || (form.method === "PAYSTACK" && !form.email)} onClick={submit}>{busy ? "Please wait…" : form.method === "PAYSTACK" ? "Open Paystack" : form.method === "MPESA_STK" ? "Send STK push" : "Record payment"}</Button></div>
      </div>
      {account && <p className="mt-3 text-sm">{account.package.name} · <strong>{formatKes(account.package.price)}</strong></p>}
      {message && <p role="status" className="mt-3 text-sm text-signal-600 dark:text-signal-300">{message}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    </Card>
    <Card><h2 className="mb-4 font-display text-lg font-semibold">Transactions</h2><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-xs opacity-60"><th className="pb-3">Customer</th><th>Amount</th><th>Method</th><th>Status</th><th>Date</th><th>Action</th></tr></thead><tbody>{payments.map(p=><tr key={p.id} className="border-t border-mist-200 dark:border-ink-700"><td className="py-3">{p.customer?.fullName || "—"}<p className="text-xs opacity-70">{p.accessAccount?.mode}</p></td><td>{formatKes(p.amount)}</td><td>{p.method}</td><td><Badge tone={p.status==="COMPLETED"?"success":p.status==="FAILED"?"danger":"warning"}>{p.status}</Badge></td><td>{formatDate(p.createdAt)}</td><td>{p.status==="PENDING" && ["CASH","BANK_TRANSFER","MANUAL"].includes(p.method) && <Button disabled={busy} size="sm" variant="outline" onClick={()=>approve(p.id)}>Approve</Button>}</td></tr>)}</tbody></table>{!payments.length && <p className="py-8 text-center text-sm opacity-60">No transactions yet.</p>}</div></Card>
  </main></>;
}
