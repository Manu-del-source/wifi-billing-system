"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Wifi, Lock, Mail } from "lucide-react";
import { Button, Input } from "@/components/ui/core";
import { api } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.post("/auth/login", form);
      window.localStorage.setItem("accessToken", data.accessToken);
      router.push("/dashboard");
    } catch {
      setError("Invalid email or password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-ink-950 px-4">
      {/* Ambient signal-pulse background — the product's signature motif */}
      <div className="pointer-events-none absolute inset-0 bg-signal-mesh" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full border border-signal-500/20 animate-pulse-ring"
            style={{ animationDelay: `${i * 0.7}s` }}
          />
        ))}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="glass-panel-strong relative z-10 w-full max-w-sm p-8"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-signal-500 text-ink-950">
            <Wifi size={22} strokeWidth={2.5} />
          </div>
          <h1 className="font-display text-xl font-bold text-mist-50">Sokoni Net</h1>
          <p className="mt-1 text-sm text-mist-200/60">Sign in to your ISP dashboard</p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div className="relative">
            <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist-200/40" />
            <Input
              type="email"
              placeholder="you@your-isp.co.ke"
              required
              className="border-ink-600 bg-ink-800/60 pl-9 text-mist-50 placeholder:text-mist-200/30"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="relative">
            <Lock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist-200/40" />
            <Input
              type="password"
              placeholder="Password"
              required
              className="border-ink-600 bg-ink-800/60 pl-9 text-mist-50 placeholder:text-mist-200/30"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>

          {error && <p className="text-sm text-danger">{error}</p>}

          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-mist-200/40">
          Demo: admin@demo-isp.co.ke / ChangeMe123!
        </p>
      </motion.div>
    </div>
  );
}
