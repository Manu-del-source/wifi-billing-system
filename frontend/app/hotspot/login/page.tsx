"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Wifi, Ticket, Smartphone, KeyRound, QrCode, ShieldCheck } from "lucide-react";
import { Button, Input } from "@/components/ui/core";
import { api } from "@/lib/api";
import { formatKes } from "@/lib/utils";

const TABS = [
  { key: "voucher", label: "Voucher", icon: Ticket },
  { key: "phone", label: "Phone / OTP", icon: Smartphone },
  { key: "credentials", label: "Username", icon: KeyRound },
  { key: "qr", label: "Scan QR", icon: QrCode },
] as const;

const PACKAGES = [
  { id: "p1", name: "1 Hour", price: 10, blurb: "Quick browsing" },
  { id: "p2", name: "Daily Unlimited", price: 50, blurb: "All-day, no cap", popular: true },
  { id: "p3", name: "Weekly", price: 250, blurb: "20GB high-speed" },
];

export default function CaptivePortalPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("voucher");
  const [agreed, setAgreed] = useState(false);
  const [selectedPackage, setSelectedPackage] = useState("p2");
  const [voucherCode, setVoucherCode] = useState("");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const redeemVoucher = async () => {
    setLoading(true);
    setStatus(null);
    try {
      await api.post("/vouchers/redeem", { code: voucherCode });
      setStatus("Connected! Enjoy your browsing.");
    } catch {
      setStatus("That voucher code didn't work — check the digits and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-ink-950 text-mist-50">
      <div className="pointer-events-none absolute inset-0 bg-signal-mesh" />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-md flex-col px-5 py-10">
        {/* Hero */}
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="relative mb-4 flex h-20 w-20 items-center justify-center">
            {[0, 1].map((i) => (
              <span
                key={i}
                className="absolute inset-0 rounded-full border border-signal-500/30 animate-pulse-ring"
                style={{ animationDelay: `${i * 1}s` }}
              />
            ))}
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-signal-500 text-ink-950 shadow-glass">
              <Wifi size={28} strokeWidth={2.5} />
            </div>
          </div>
          <h1 className="font-display text-2xl font-bold">Demo Broadband Ltd</h1>
          <p className="mt-1 text-sm text-mist-200/60">Get connected in seconds. Pick a plan, pay, browse.</p>
        </div>

        {/* Package tiers */}
        <div className="mb-6 grid grid-cols-3 gap-2.5">
          {PACKAGES.map((p) => (
            <button
              key={p.id}
              onClick={() => setSelectedPackage(p.id)}
              className={`relative rounded-xl border p-3 text-left transition ${
                selectedPackage === p.id
                  ? "border-signal-500 bg-signal-500/10"
                  : "border-ink-600 bg-ink-800/40 hover:border-ink-500"
              }`}
            >
              {p.popular && (
                <span className="absolute -top-2 right-2 rounded-full bg-amber px-1.5 py-0.5 text-[10px] font-bold text-ink-950">
                  BEST
                </span>
              )}
              <p className="text-xs font-medium text-mist-200/70">{p.name}</p>
              <p className="mt-1 font-display text-base font-bold tabular">{formatKes(p.price)}</p>
              <p className="mt-0.5 text-[11px] text-mist-200/50">{p.blurb}</p>
            </button>
          ))}
        </div>

        {/* Login method tabs */}
        <div className="mb-4 grid grid-cols-4 gap-1.5 rounded-xl bg-ink-800/50 p-1.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-medium transition ${
                tab === t.key ? "bg-signal-500 text-ink-950" : "text-mist-200/60 hover:text-mist-50"
              }`}
            >
              <t.icon size={15} />
              {t.label}
            </button>
          ))}
        </div>

        <div className="glass-panel-strong flex-1 border-ink-700 p-5">
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.15 }}>
              {tab === "voucher" && (
                <div className="space-y-3">
                  <label className="block text-xs font-medium text-mist-200/60">Scratch card / voucher code</label>
                  <Input
                    placeholder="e.g. WB7F92X9"
                    className="border-ink-600 bg-ink-800/60 text-center font-mono text-lg tracking-widest text-mist-50 placeholder:text-mist-200/30"
                    value={voucherCode}
                    onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                  />
                  <Button className="w-full" size="lg" disabled={!voucherCode || !agreed || loading} onClick={redeemVoucher}>
                    {loading ? "Connecting…" : "Connect"}
                  </Button>
                </div>
              )}

              {tab === "phone" && (
                <div className="space-y-3">
                  <label className="block text-xs font-medium text-mist-200/60">M-Pesa phone number</label>
                  <Input
                    placeholder="07XX XXX XXX"
                    className="border-ink-600 bg-ink-800/60 text-mist-50 placeholder:text-mist-200/30"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                  <Button className="w-full" size="lg" disabled={!phone || !agreed}>
                    Pay {formatKes(PACKAGES.find((p) => p.id === selectedPackage)?.price ?? 0)} & Connect
                  </Button>
                  <p className="text-center text-[11px] text-mist-200/40">You'll get an M-Pesa prompt on your phone to complete payment.</p>
                </div>
              )}

              {tab === "credentials" && (
                <div className="space-y-3">
                  <Input placeholder="Username" className="border-ink-600 bg-ink-800/60 text-mist-50 placeholder:text-mist-200/30" />
                  <Input placeholder="Password" type="password" className="border-ink-600 bg-ink-800/60 text-mist-50 placeholder:text-mist-200/30" />
                  <Button className="w-full" size="lg" disabled={!agreed}>Connect</Button>
                </div>
              )}

              {tab === "qr" && (
                <div className="flex flex-col items-center gap-3 py-4 text-center">
                  <div className="flex h-32 w-32 items-center justify-center rounded-xl border border-dashed border-ink-600 bg-ink-800/40">
                    <QrCode size={48} className="text-mist-200/30" />
                  </div>
                  <p className="text-xs text-mist-200/50">Scan the QR code on your receipt or table tent to connect instantly — no typing needed.</p>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {status && <p className="mt-3 text-center text-sm text-signal-300">{status}</p>}
        </div>

        {/* Terms acceptance */}
        <label className="mt-5 flex items-start gap-2.5 text-xs text-mist-200/50">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5" />
          <span>
            I agree to the <a className="text-signal-400 underline underline-offset-2">Terms &amp; Conditions</a> and fair usage policy for this network.
          </span>
        </label>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-mist-200/30">
          <ShieldCheck size={12} /> Secured &amp; billed by Sokoni Net
        </div>
      </div>
    </div>
  );
}
