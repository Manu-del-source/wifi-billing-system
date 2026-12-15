"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  LayoutDashboard, Users, Package, Ticket, Wallet, Router as RouterIcon,
  BarChart3, Settings, ChevronsLeft, ChevronsRight, Wifi, Building2, HelpCircle, Menu, X,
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

function NavigationLinks({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Dashboard navigation" className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-2">
      {navItems.map((item) => {
        const active = pathname === item.href || pathname?.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            aria-label={collapsed ? item.label : undefined}
            title={collapsed ? item.label : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
              active
                ? "bg-signal-500/10 text-signal-700 dark:text-signal-300"
                : "text-ink-700 hover:bg-mist-100 dark:text-mist-200/80 dark:hover:bg-ink-800"
            )}
          >
            <item.icon size={18} strokeWidth={2} className="shrink-0" aria-hidden="true" />
            {!collapsed && <span>{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNavigation() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogId = useId();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const closeMenu = () => dialogRef.current?.close();

  useEffect(() => {
    // Also close if a route changes via browser history or another control.
    dialogRef.current?.close();
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onResize = () => {
      if (desktop.matches) dialogRef.current?.close();
    };
    desktop.addEventListener("change", onResize);
    onResize();
    return () => {
      document.body.style.overflow = previousOverflow;
      desktop.removeEventListener("change", onResize);
    };
  }, [open]);

  return (
    <div className="shrink-0 lg:hidden">
      <button
        ref={triggerRef}
        type="button"
        aria-label="Open navigation menu"
        aria-haspopup="dialog"
        aria-controls={dialogId}
        aria-expanded={open}
        onClick={() => {
          dialogRef.current?.showModal();
          setOpen(true);
        }}
        className="flex h-11 w-11 items-center justify-center rounded-lg border border-mist-200 bg-white/60 text-ink-700 hover:bg-mist-100 dark:border-ink-600 dark:bg-ink-800/60 dark:text-mist-100"
      >
        <Menu size={22} aria-hidden="true" />
      </button>

      <dialog
        ref={dialogRef}
        id={dialogId}
        aria-labelledby={titleId}
        onClose={() => {
          setOpen(false);
          if (triggerRef.current?.getClientRects().length) triggerRef.current.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeMenu();
        }}
        className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none border-0 bg-transparent p-0 backdrop:bg-ink-950/60"
      >
        <div className="flex h-full w-[85%] max-w-xs flex-col overflow-hidden border-r border-mist-200 bg-white text-ink-900 shadow-glass dark:border-ink-700 dark:bg-ink-900 dark:text-mist-50">
          <div className="flex shrink-0 items-center gap-2.5 border-b border-mist-200 px-4 py-3 dark:border-ink-700">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-signal-500 text-ink-950">
              <Wifi size={16} strokeWidth={2.5} aria-hidden="true" />
            </span>
            <h2 id={titleId} className="flex-1 font-display text-base font-bold">Sokoni Net</h2>
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={closeMenu}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-700 hover:bg-mist-100 dark:text-mist-100 dark:hover:bg-ink-800"
            >
              <X size={22} aria-hidden="true" />
            </button>
          </div>
          <NavigationLinks onNavigate={closeMenu} />
        </div>
      </dialog>
    </div>
  );
}

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <motion.aside
      animate={{ width: collapsed ? 76 : 248 }}
      transition={{ duration: 0.2, ease: "easeInOut" }}
      className="sticky top-0 hidden h-screen shrink-0 flex-col border-r border-mist-200 bg-white/70 backdrop-blur-xl dark:border-ink-700 dark:bg-ink-950/70 lg:flex"
    >
      <div className="flex h-16 shrink-0 items-center gap-2.5 px-5">
        <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-signal-500 text-ink-950">
          <Wifi size={16} strokeWidth={2.5} />
        </div>
        {!collapsed && <span className="font-display text-base font-bold text-ink-900 dark:text-mist-50">Sokoni Net</span>}
      </div>

      <NavigationLinks collapsed={collapsed} />

      <button
        type="button"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((c) => !c)}
        className="mx-3 mb-4 flex shrink-0 items-center justify-center gap-2 rounded-lg border border-mist-200 py-2 text-xs text-ink-600 hover:bg-mist-100 dark:border-ink-700 dark:text-mist-200/70 dark:hover:bg-ink-800"
      >
        {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
      </button>
    </motion.aside>
  );
}
