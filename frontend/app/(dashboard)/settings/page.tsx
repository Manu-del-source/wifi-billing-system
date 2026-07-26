"use client";

import { useState } from "react";
import { Building2, Mail, MessageSquare, Smartphone, Palette } from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { Card, Button, Input } from "@/components/ui/core";

const SECTIONS = [
  { key: "company", label: "Company profile", icon: Building2 },
  { key: "branding", label: "Branding", icon: Palette },
  { key: "smtp", label: "Email (SMTP)", icon: Mail },
  { key: "sms", label: "SMS gateway", icon: MessageSquare },
  { key: "mpesa", label: "M-Pesa (Daraja)", icon: Smartphone },
];

export default function SettingsPage() {
  const [active, setActive] = useState("company");

  return (
    <>
      <Topbar title="Settings" />
      <main className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-4">
        <Card className="h-fit lg:col-span-1">
          <nav className="space-y-1">
            {SECTIONS.map((s) => (
              <button
                key={s.key}
                onClick={() => setActive(s.key)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition ${
                  active === s.key
                    ? "bg-signal-500/10 text-signal-600 dark:text-signal-300"
                    : "text-ink-700 hover:bg-mist-100 dark:text-mist-200/80 dark:hover:bg-ink-800"
                }`}
              >
                <s.icon size={16} /> {s.label}
              </button>
            ))}
          </nav>
        </Card>

        <Card className="lg:col-span-3">
          {active === "company" && (
            <Section title="Company profile">
              <Field label="Company name" placeholder="Demo Broadband Ltd" />
              <Field label="Contact email" placeholder="ops@demo-isp.co.ke" />
              <Field label="Contact phone" placeholder="254700000000" />
              <Field label="Tax ID (KRA PIN)" placeholder="P0512345678A" />
            </Section>
          )}
          {active === "branding" && (
            <Section title="Branding">
              <Field label="Primary color" placeholder="#05C7A6" />
              <Field label="Custom domain" placeholder="wifi.your-isp.co.ke" />
              <p className="text-xs text-ink-600/60 dark:text-mist-200/50">
                Logo upload, favicon, and captive-portal theming are applied instantly across the admin dashboard and the customer-facing hotspot login page.
              </p>
            </Section>
          )}
          {active === "smtp" && (
            <Section title="Email (SMTP)">
              <Field label="SMTP host" placeholder="smtp.mailgun.org" />
              <Field label="SMTP port" placeholder="587" />
              <Field label="SMTP username" placeholder="postmaster@your-domain.com" />
              <Field label="SMTP password" placeholder="••••••••" type="password" />
            </Section>
          )}
          {active === "sms" && (
            <Section title="SMS gateway">
              <Field label="Provider" placeholder="Africa's Talking" />
              <Field label="API key" placeholder="••••••••" type="password" />
              <Field label="Sender ID" placeholder="DEMOISP" />
            </Section>
          )}
          {active === "mpesa" && (
            <Section title="M-Pesa (Daraja API)">
              <Field label="Environment" placeholder="sandbox" />
              <Field label="Shortcode (PayBill/Till)" placeholder="174379" />
              <Field label="Consumer key" placeholder="••••••••" type="password" />
              <Field label="Consumer secret" placeholder="••••••••" type="password" />
              <Field label="Passkey" placeholder="••••••••" type="password" />
              <Field label="Callback URL" placeholder="https://your-domain.com/api/payments/mpesa/callback" />
            </Section>
          )}
        </Card>
      </main>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-4 font-display text-base font-bold text-ink-900 dark:text-mist-50">{title}</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
      <div className="mt-6 flex justify-end">
        <Button>Save changes</Button>
      </div>
    </div>
  );
}

function Field({ label, placeholder, type = "text" }: { label: string; placeholder: string; type?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-ink-600/70 dark:text-mist-200/60">{label}</span>
      <Input placeholder={placeholder} type={type} />
    </label>
  );
}
