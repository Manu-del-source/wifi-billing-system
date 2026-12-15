import { Sidebar } from "@/components/layout/sidebar";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-signal-mesh bg-mist-50 dark:bg-ink-900">
      <Sidebar />
      <div className="min-h-screen min-w-0 flex-1">{children}</div>
    </div>
  );
}
