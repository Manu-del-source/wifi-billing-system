"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Users, Wallet, Wifi, Activity } from "lucide-react";
import { AreaChart, Area, ResponsiveContainer, XAxis, YAxis, Tooltip, PieChart, Pie, Cell } from "recharts";
import { Topbar } from "@/components/layout/topbar";
import { Card, CardHeader, CardTitle } from "@/components/ui/core";
import { StatCard } from "@/components/ui/stat-card";
import { api } from "@/lib/api";
import { formatKes } from "@/lib/utils";

interface SalesPoint { date: string; revenue: number; count: number }
interface PackagePop { name: string; count: number; revenue: number }

const PIE_COLORS = ["#05C7A6", "#6366F1", "#F5A623", "#5FE3C9"];

export default function DashboardOverviewPage() {
  const [sales, setSales] = useState<SalesPoint[]>([]);
  const [packages, setPackages] = useState<PackagePop[]>([]);
  const [activeUsers, setActiveUsers] = useState({ activeSessions: 0, activeSubscriptions: 0, pppoe: 0, hotspot: 0 });
  const [totalRevenue, setTotalRevenue] = useState(0);

  const [error,setError]=useState("");
  useEffect(() => {
    api
      .get("/reports/sales?range=30d")
      .then(({ data }) => {
        setSales(data.data.series);
        setTotalRevenue(data.data.totalRevenue ?? 0);
      })
      .catch(() => setError("Unable to load all live metrics."));

    api
      .get("/reports/package-popularity?range=30d")
      .then(({ data }) => setPackages(data.data))
      .catch(() => setError("Unable to load all live metrics."));

    api
      .get("/reports/active-users")
      .then(({ data }) => setActiveUsers(data.data))
      .catch(() => setError("Unable to load all live metrics."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <Topbar title="Overview" />
      <main className="space-y-6 p-6">{error&&<p role="alert" className="text-danger text-sm">{error}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Revenue (30d)" value={formatKes(totalRevenue)} delta="Verified payments" icon={Wallet} accent="signal" />
          <StatCard label="Enabled PPPoE" value={activeUsers.pppoe.toLocaleString()} delta="Last successful router sync" icon={Wifi} accent="indigo" />
          <StatCard label="Active subscriptions" value={activeUsers.activeSubscriptions.toLocaleString()} delta="Unexpired" icon={Users} accent="amber" />
          <StatCard label="Enabled hotspot" value={activeUsers.hotspot.toLocaleString()} delta="Last successful router sync" icon={Activity} accent="signal" />
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>Revenue trend</CardTitle>
              <span className="text-xs text-ink-600/60 dark:text-mist-200/50">Last 30 days</span>
            </CardHeader>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={sales}>
                  <defs>
                    <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#05C7A6" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#05C7A6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={40} />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: "1px solid #DFE4EE", fontSize: 12 }}
                    formatter={(value: number) => formatKes(value)}
                  />
                  <Area type="monotone" dataKey="revenue" stroke="#05C7A6" strokeWidth={2} fill="url(#revenueGradient)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Package popularity</CardTitle>
            </CardHeader>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={packages} dataKey="count" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                    {packages.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => `${value} sales`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-2 space-y-2">
              {packages.map((p, i) => (
                <li key={p.name} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-ink-700 dark:text-mist-200/80">
                    <span className="h-2 w-2 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    {p.name}
                  </span>
                  <span className="tabular font-medium text-ink-900 dark:text-mist-50">{p.count}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }}>
          <Card>
            <CardHeader>
              <CardTitle>Recent transactions</CardTitle>
            </CardHeader>
            <RecentPaymentsTable />
          </Card>
        </motion.div>
      </main>
    </>
  );
}

function RecentPaymentsTable() {
  const [error,setError]=useState("");
  const [rows, setRows] = useState<Array<{ id: string; customer?: { fullName: string }; amount: string; method: string; status: string; createdAt: string }>>([]);

  useEffect(() => {
    api
      .get("/payments?pageSize=8")
      .then(({ data }) => setRows(data.data))
      .catch(() => setError("Unable to load all live metrics."));
  }, []);

  if (error) return <p role="alert" className="text-danger text-sm">{error}</p>;
  if (!rows.length) {
    return <p className="py-8 text-center text-sm text-ink-600/60 dark:text-mist-200/50">No transactions yet — payments will appear here in real time.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs uppercase tracking-wide text-ink-600/60 dark:text-mist-200/50">
            <th className="pb-3 font-medium">Customer</th>
            <th className="pb-3 font-medium">Amount</th>
            <th className="pb-3 font-medium">Method</th>
            <th className="pb-3 font-medium">Status</th>
            <th className="pb-3 font-medium">Date</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-mist-200/70 dark:divide-ink-700/70">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="py-2.5">{r.customer?.fullName ?? "—"}</td>
              <td className="py-2.5 tabular">{formatKes(r.amount)}</td>
              <td className="py-2.5">{r.method}</td>
              <td className="py-2.5">{r.status}</td>
              <td className="py-2.5 text-ink-600/60 dark:text-mist-200/50">{new Date(r.createdAt).toLocaleString("en-KE")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
