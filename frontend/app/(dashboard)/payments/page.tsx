"use client";

import { useEffect, useState } from "react";
import { Smartphone, CheckCircle2, RotateCcw } from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { Card, Button, Input, Badge } from "@/components/ui/core";
import { api } from "@/lib/api";
import { formatKes, formatDate } from "@/lib/utils";

interface Payment {
  id: string;
  customer?: { fullName: string };
  amount: string | number;
  method: string;
  status: string;
  createdAt: string;
}

const SAMPLE: Payment[] = [
  { id: "1", customer: { fullName: "Grace Wanjiru" }, amount: 50, method: "MPESA_STK", status: "COMPLETED", createdAt: new Date().toISOString() },
  { id: "2", customer: { fullName: "Kevin Otieno" }, amount: 1500, method: "MPESA_STK", status: "PENDING", createdAt: new Date().toISOString() },
  { id: "3", customer: { fullName: "Fatuma Ali" }, amount: 250, method: "CASH", status: "PENDING", createdAt: new Date().toISOString() },
];

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  COMPLETED: "success",
  PENDING: "warning",
  FAILED: "danger",
  REVERSED: "danger",
  REFUNDED: "neutral",
  PROCESSING: "warning",
};

export default function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>(SAMPLE);
  const [stkForm, setStkForm] = useState({ customerId: "", packageId: "", phone: "" });
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api.get("/payments").then(({ data }) => setPayments(data.data.length ? data.data : SAMPLE)).catch(() => undefined);
  }, []);

  const sendStk = async () => {
    setSending(true);
    setMessage(null);
    try {
      const { data } = await api.post("/payments/mpesa/stk-push", stkForm);
      setMessage(data.data.customerMessage ?? "STK push sent — awaiting customer confirmation.");
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? "Failed to initiate STK push";
      setMessage(msg);
    } finally {
      setSending(false);
    }
  };

  const approve = async (id: string) => {
    await api.post(`/payments/${id}/approve`).catch(() => undefined);
    setPayments((prev) => prev.map((p) => (p.id === id ? { ...p, status: "COMPLETED" } : p)));
  };

  return (
    <>
      <Topbar title="Payments" />
      <main className="space-y-6 p-6">
        <Card>
          <h3 className="mb-4 flex items-center gap-2 font-display text-sm font-semibold text-ink-900 dark:text-mist-50">
            <Smartphone size={16} className="text-signal-500" /> Send M-Pesa STK Push
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <Input placeholder="Customer ID" value={stkForm.customerId} onChange={(e) => setStkForm({ ...stkForm, customerId: e.target.value })} />
            <Input placeholder="Package ID" value={stkForm.packageId} onChange={(e) => setStkForm({ ...stkForm, packageId: e.target.value })} />
            <Input placeholder="Phone (2547XXXXXXXX)" value={stkForm.phone} onChange={(e) => setStkForm({ ...stkForm, phone: e.target.value })} />
            <Button onClick={sendStk} disabled={sending || !stkForm.phone}>{sending ? "Sending…" : "Send STK Push"}</Button>
          </div>
          {message && <p className="mt-3 text-sm text-ink-700 dark:text-mist-200/80">{message}</p>}
        </Card>

        <Card>
          <h3 className="mb-4 font-display text-sm font-semibold text-ink-900 dark:text-mist-50">Transactions</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-ink-600/60 dark:text-mist-200/50">
                  <th className="pb-3 font-medium">Customer</th>
                  <th className="pb-3 font-medium">Amount</th>
                  <th className="pb-3 font-medium">Method</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">Date</th>
                  <th className="pb-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-mist-200/70 dark:divide-ink-700/70">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3">{p.customer?.fullName ?? "—"}</td>
                    <td className="py-3 tabular">{formatKes(p.amount)}</td>
                    <td className="py-3">{p.method.replace("MPESA_", "M-Pesa ")}</td>
                    <td className="py-3"><Badge tone={STATUS_TONE[p.status] ?? "neutral"}>{p.status}</Badge></td>
                    <td className="py-3 text-ink-600/60 dark:text-mist-200/50">{formatDate(p.createdAt)}</td>
                    <td className="py-3">
                      {p.status === "PENDING" && (p.method === "CASH" || p.method === "BANK_TRANSFER" || p.method === "MANUAL") ? (
                        <Button size="sm" variant="outline" onClick={() => approve(p.id)}>
                          <CheckCircle2 size={14} /> Approve
                        </Button>
                      ) : p.status === "COMPLETED" ? (
                        <Button size="sm" variant="ghost"><RotateCcw size={14} /> Refund</Button>
                      ) : (
                        <span className="text-xs text-ink-600/40">—</span>
                      )}
                    </td>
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
