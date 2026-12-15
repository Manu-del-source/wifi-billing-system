"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  LayoutDashboard, Users, Package, Ticket, Wallet, Router as RouterIcon,
  BarChart3, Settings, ChevronsLeft, ChevronsRight, Wifi, Building2, HelpCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/access", label: "Connections", icon: Wifi },
  { href: "/packages", label: "Packages", icon: Package },
  { href: "/vouchers", label: "Vouchers", icon: Ticket },
  { href: "/payments", label: "Payments", icon: Wallet },
  { href: "/routers", label: "Routers", icon: RouterIcon },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/tenants", label: "ISP Tenants", icon: Building2 },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/connection-help", label: "Connection help", icon: HelpCircle },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <motion.aside
      animate={{ width: collapsed ? 76 : 248 }}
      transition={{ duration: 0.2, ease: "easeInOut" }}
      className="sticky top-0 hidden h-screen shrink-0 flex-col border-r border-mist-200 bg-white/70 backdrop-blur-xl dark:border-ink-700 dark:bg-ink-950/70 lg:flex"
    >
      <div className="flex h-16 items-center gap-2.5 px-5">
        <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-signal-500 text-ink-950">
          <Wifi size={16} strokeWidth={2.5} />
        </div>
        {!collapsed && <span className="font-display text-base font-bold text-ink-900 dark:text-mist-50">Sokoni Net</span>}
      </div>

      <nav className="flex-1 space-y-1 px-3 py-2">
        {navItems.map((item) => {
          const active = pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
                active
                  ? "bg-signal-500/10 text-signal-600 dark:text-signal-300"
                  : "text-ink-700 hover:bg-mist-100 dark:text-mist-200/80 dark:hover:bg-ink-800"
              )}
            >
              <item.icon size={18} strokeWidth={2} />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <button
        onClick={() => setCollapsed((c) => !c)}
        className="mx-3 mb-4 flex items-center justify-center gap-2 rounded-lg border border-mist-200 py-2 text-xs text-ink-600 hover:bg-mist-100 dark:border-ink-700 dark:text-mist-200/70 dark:hover:bg-ink-800"
      >
        {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
      </button>
    </motion.aside>
  );
}
