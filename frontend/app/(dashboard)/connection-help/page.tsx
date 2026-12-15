"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, ClipboardCopy, ExternalLink, HelpCircle, Laptop, Network, Router, ShieldCheck, Wifi } from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { Button, Card } from "@/components/ui/core";

type Step={id:string;title:string;body:string;command?:string};
type Mode="simulator"|"physical";
type Service="pppoe"|"hotspot"|"both";
const simulatorSteps:Step[]=[
  {id:"sim-start",title:"Start the laptop lab",body:"From your Sokoni Net repository, start the existing test environment. It is bound to localhost and uses a simulated router.",command:"sudo docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml up -d --build"},
  {id:"sim-seed",title:"Initialize the test data",body:"Create the lab administrator, sample customer, plans and simulated router. Use the administrator credentials in your private backend/.env file.",command:"sudo docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml exec backend npm run prisma:seed"},
  {id:"sim-check",title:"Test the simulated router",body:"Open Routers, select the simulated device and use Test connection. A simulated result does not mean a physical MikroTik has been reached."},
  {id:"sim-customer",title:"Try subscriber billing",body:"Open Connections and create a connection for the Lab Subscriber using a matching test plan. Record and approve a manual test payment or redeem a test hotspot voucher. Check activation and expiry. No actual internet traffic is carried."},
];
const physicalSteps:Step[]=[
  {id:"wire",title:"Connect to the management network",body:"Use a spare MikroTik you own or administer. Back up its configuration first. Connect the laptop to an approved LAN/management port; never expose router management to subscriber networks or WAN. Open WinBox or WebFig using the router's actual management IP."},
  {id:"router-user",title:"Create a dedicated API account",body:"In WinBox, open System → Users → Groups. Create a billing-only group with read, write and api permissions, then create a unique user and strong password. Restrict allowed source addresses to the billing host's management address. Do not use the default full administrator account."},
  {id:"tls",title:"Enable API-SSL (port 8729)",body:"In IP → Services, configure api-ssl on port 8729 with a certificate valid for the management hostname or IP. Restrict the service and input firewall to the billing host. The backend verifies certificates: use a publicly trusted certificate or export only the public CA certificate for the private-CA option. Never disable TLS verification.",command:"/ip/service/print"},
  {id:"allowlist",title:"Allow only this router inside the billing backend",body:"Open the private backend/.env file and set ROUTER_ALLOWED_HOSTS to the exact management hostname/IP you will use in the dashboard. Multiple approved hosts can be separated with commas. Do not put passwords or keys in Git. Example only:",command:"ROUTER_ALLOWED_HOSTS=192.168.88.1"},
  {id:"stop-simulator",title:"Stop the simulator without deleting its database",body:"This prevents the two local environments fighting for port 8080. Your simulator data remains in its existing Docker volume.",command:"sudo docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml stop"},
  {id:"physical-start",title:"Start the separate physical-router check environment",body:"This uses a separate Docker project/database, real router connectivity with TLS and no live Paystack or Daraja keys. It is intended only for an isolated hardware lab. If you use a private CA, follow the certificate instructions below before starting.",command:"sudo docker compose -p sokoni-router-check -f docker-compose.yml -f compose.router-check.yml up -d --build"},
  {id:"physical-seed",title:"Initialize the hardware-test administrator",body:"Create the administrator in the separate database. Use the existing private ADMIN_EMAIL and ADMIN_PASSWORD; this seed does not create a live customer network.",command:"sudo docker compose -p sokoni-router-check -f docker-compose.yml -f compose.router-check.yml exec backend npm run prisma:seed"},
  {id:"register",title:"Register the router in the dashboard",body:"Open http://localhost:8080/login on the laptop, sign in and go to Routers → Add MikroTik router. Enter the management host, port 8729, dedicated API username/password and keep TLS verification enabled. Then select Test connection. An API identity response confirms management access only, not subscriber connectivity."},
];
const pppoeSteps:Step[]=[
  {id:"pppoe-setup",title:"Prepare PPPoE on the subscriber interface",body:"Using your own network topology, configure a PPPoE server on a dedicated subscriber VLAN or bridge, not on your management LAN. Configure a valid PPP local address, a non-overlapping remote IP pool and the routing/NAT and firewall policy. Use the PPPoE server, not the router's upstream PPPoE client.",command:"/interface/pppoe-server/server/print\n/ip/pool/print\n/ppp/profile/print"},
  {id:"pppoe-save",title:"Enter PPPoE settings and create a subscriber",body:"In Routers → Access settings, enter the actual PPPoE local IP and the exact remote IP pool name (not an IP range). In Connections, select PPPoE, your customer and a compatible time-based plan. Share the generated network credentials privately."},
  {id:"pppoe-verify",title:"Verify the CPE connects and expires",body:"Configure the customer's own CPE/ONT WAN as a PPPoE client with the generated credentials. Verify a test payment enables access at the assigned speed, an unpaid or expired user has no unrestricted access, and Live sessions shows the correct user."},
];
const hotspotSteps:Step[]=[
  {id:"hotspot-setup",title:"Prepare a separate hotspot network",body:"Create a dedicated hotspot interface/VLAN with DHCP, DNS, routing and subscriber isolation. Use RouterOS IP → Hotspot setup on the correct interface. Configure a valid hostname and certificate for the HTTPS hotspot login method.",command:"/ip/hotspot/print\n/ip/hotspot/profile/print"},
  {id:"hotspot-save",title:"Enter hotspot settings",body:"In Routers → Access settings, enter the exact RouterOS hotspot server name and its trusted HTTPS login URL. Open the captive portal link from the router card. Configure the pre-authentication walled garden only for the billing and required payment endpoints; do not open all internet traffic."},
  {id:"hotspot-verify",title:"Test the subscriber login",body:"Connect a test phone to the hotspot WiFi, open the portal, redeem an unused test voucher, and check the login and expiry. Verify the actual router accepts the HTTPS login and removes access after expiry."},
];
const troubleshooting=[
  {title:"Simulator mode blocks the physical device",body:"The laptop compose.lab.yml intentionally refuses real router API operations. Stop it and start the separate hardware-check Compose project using the Physical router guide."},
  {title:"Connection timed out / network unreachable",body:"Verify the Ethernet connection, management IP, hostname resolution, management VLAN and firewall. The backend container must have a route to the actual router, not merely the laptop browser. Check the allowed source IP seen by the router."},
  {title:"Connection refused",body:"Check IP → Services and confirm api-ssl is enabled and listening at the configured port. Verify the RouterOS input firewall and address restriction. Do not forward this port from the public internet."},
  {title:"SSL or certificate validation failed",body:"Verify the certificate validity and SAN matches the exact dashboard hostname/IP. For an operator-owned CA, install its public certificate into the backend using the optional Compose override. Do not use an untrusted certificate or disable verification."},
  {title:"Login failed / not enough permissions",body:"Check the dedicated API user, password, allowed source address and its read/write/api group. Never share the API password, encryption keys or an unredacted configuration export with support."},
  {title:"API connected but subscribers cannot get online",body:"API reachability is not proof of PPPoE/Hotspot readiness. Check the server/interface, input and forward firewall rules, IP pools, routing, network credentials, payment status and router synchronization. For captive portals test the allowed pre-login services and HTTPS login."},
  {title:"After expiry, the renewal page does not open",body:"A physical restricted PPPoE renewal profile and firewall/captive-detection configuration require hardware acceptance. A simulator cannot prove customer packet isolation. Do not redirect or intercept arbitrary HTTPS traffic."},
];
function CopyCommand({value}:{value:string}){
  const [feedback,setFeedback]=useState("");
  const copy=async()=>{try{await navigator.clipboard.writeText(value);setFeedback("Copied");}catch{setFeedback("Select the text to copy");}};
  return <div className="mt-3 overflow-hidden rounded-lg border border-mist-200 bg-mist-50 dark:border-ink-700 dark:bg-ink-950">
    <div className="flex items-center justify-between gap-2 px-3 pt-2"><span className="text-xs text-ink-600/70 dark:text-mist-200/70">Command / example</span><Button variant="ghost" size="sm" onClick={copy}><ClipboardCopy size={14}/>{feedback||"Copy"}</Button></div>
    <pre className="overflow-x-auto px-3 pb-3 pt-1 font-mono text-xs leading-relaxed"><code>{value}</code></pre>
  </div>;
}
export default function ConnectionHelp(){
  const [mode,setMode]=useState<Mode>("simulator");
  const [service,setService]=useState<Service>("both");
  const [done,setDone]=useState<Record<string,boolean>>({});
  const steps=mode==="simulator"?simulatorSteps:[...physicalSteps,...(service!=="hotspot"?pppoeSteps:[]),...(service!=="pppoe"?hotspotSteps:[])];
  const count=steps.filter(s=>done[s.id]).length;
  return <><Topbar title="Connection help"/>
    <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <Link href="/routers" className="inline-flex items-center gap-2 text-sm font-medium text-signal-600 dark:text-signal-300"><ArrowLeft size={16}/> Back to routers</Link>
      <Card className="space-y-4">
        <div className="flex items-start gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-signal-500/15 text-signal-600 dark:text-signal-300"><Network size={24}/></div><div><h2 className="text-2xl font-bold">Connect your MikroTik</h2><p className="mt-1 max-w-2xl text-sm opacity-75">Choose the environment you are using. Follow each step, then verify the connection in the Routers dashboard.</p></div></div>
        <div className="grid gap-3 sm:grid-cols-2">
          {([{id:"simulator",title:"Laptop simulator",description:"Practice without hardware or real payments.",icon:Laptop},{id:"physical",title:"Physical MikroTik",description:"Test a real router on an isolated management network.",icon:Router}] as const).map(item=><button type="button" key={item.id} aria-pressed={mode===item.id} onClick={()=>setMode(item.id)} className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${mode===item.id?"border-signal-500 bg-signal-500/10":"border-mist-200 dark:border-ink-700"}`}><item.icon size={23} className="shrink-0"/><div><p className="font-semibold">{item.title}</p><p className="mt-1 text-sm opacity-75">{item.description}</p></div>{mode===item.id&&<CheckCircle2 size={18} className="ml-auto shrink-0 text-signal-600 dark:text-signal-300"/>}</button>)}
        </div>
        {mode==="physical"&&<div><p className="mb-2 text-sm font-medium">Which service are you configuring?</p><div className="flex flex-wrap gap-2">{([{id:"pppoe",label:"PPPoE"},{id:"hotspot",label:"Hotspot"},{id:"both",label:"Both"}] as const).map(s=><Button key={s.id} aria-pressed={service===s.id} variant={service===s.id?"primary":"outline"} size="sm" onClick={()=>setService(s.id)}>{s.label}</Button>)}</div></div>}
      </Card>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-bold">Setup checklist</h2><p className="text-sm opacity-70">{count} of {steps.length} steps marked complete</p></div><Button variant="ghost" size="sm" onClick={()=>setDone(prev=>Object.fromEntries(Object.entries(prev).filter(([id])=>!steps.some(s=>s.id===id))))}>Reset checklist</Button></div>
          <div role="progressbar" aria-label="Setup checklist completion" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={count} className="mb-5 h-2 overflow-hidden rounded-full bg-mist-200 dark:bg-ink-700"><div className="h-full bg-signal-500 transition-all" style={{width:`${count/steps.length*100}%`}}/></div>
          <div className="space-y-3">{steps.map(step=><section key={step.id} className="rounded-xl border border-mist-200 p-4 dark:border-ink-700">
            <label className="flex cursor-pointer items-start gap-3"><input aria-label={`Mark ${step.title} complete`} type="checkbox" className="mt-1 h-4 w-4 accent-signal-600" checked={!!done[step.id]} onChange={e=>setDone(prev=>({...prev,[step.id]:e.target.checked}))}/><div className="min-w-0"><h3 className="font-semibold">{step.title}</h3><p className="mt-1 text-sm leading-relaxed opacity-80">{step.body}</p></div></label>
            {step.command&&<CopyCommand value={step.command}/>}
          </section>)}</div>
          <p className="mt-4 text-xs opacity-65">Checking a box tracks your progress only; it does not configure or verify the router.</p>
          <Link href="/routers" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-signal-500 px-4 py-3 text-sm font-semibold text-ink-950 hover:bg-signal-600">Open routers <ArrowRight size={16}/></Link>
        </Card>
        <div className="space-y-4">
          <Card><div className="flex items-center gap-2"><ShieldCheck size={20} className="text-signal-600"/><h2 className="font-semibold">Safety before connection</h2></div><ul className="mt-3 space-y-2 text-sm leading-relaxed opacity-80"><li>Only manage a router you own or have permission to administer.</li><li>Keep API access on the trusted management network.</li><li>Never disable certificate validation or share admin secrets.</li><li>Use a separate test network before provisioning paying customers.</li></ul></Card>
          {mode==="physical"&&<Card><h2 className="font-semibold">Using a private CA?</h2><p className="mt-2 text-sm leading-relaxed opacity-80">Save only the public CA certificate (PEM) as <code>router-ca.pem</code> in the repository root, not its private key. Run the hardware-check commands with the additional CA override:</p><CopyCommand value={"sudo docker compose -p sokoni-router-check -f docker-compose.yml -f compose.router-check.yml -f compose.router-ca.yml up -d --build"}/><p className="mt-2 text-xs opacity-70">Use the same file arguments when recreating the backend. The optional trust mount is read-only.</p></Card>}
          <Card><h2 className="font-semibold">Official RouterOS guides</h2><ul className="mt-3 space-y-3 text-sm">{[{url:"https://manual.mikrotik.com/docs/getting-started/first-time-configuration/",title:"First-time configuration"},{url:"https://manual.mikrotik.com/docs/developer-guides/api/",title:"RouterOS API and API-SSL"},{url:"https://manual.mikrotik.com/docs/authentication-authorization-accounting/user/",title:"Users and permissions"},{url:"https://manual.mikrotik.com/docs/virtual-private-networks/pppoe/",title:"PPPoE configuration"},{url:"https://manual.mikrotik.com/docs/authentication-authorization-accounting/hotspot-captive-portal/",title:"Hotspot captive portal"}].map(item=><li key={item.url}><a href={item.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 text-signal-600 hover:underline dark:text-signal-300">{item.title}<ExternalLink size={14}/></a></li>)}</ul></Card>
        </div>
      </div>
      <Card><div className="mb-4 flex items-center gap-2"><HelpCircle size={22}/><h2 className="text-lg font-bold">Troubleshooting</h2></div><div className="divide-y divide-mist-200 dark:divide-ink-700">{troubleshooting.map(item=><details key={item.title} className="group py-3"><summary className="flex cursor-pointer items-center justify-between gap-2 list-none font-medium">{item.title}<ChevronDown size={16} className="shrink-0 transition group-open:rotate-180"/></summary><p className="mt-2 text-sm leading-relaxed opacity-80">{item.body}</p></details>)}</div></Card>
      <Card><div className="flex items-center gap-2"><Wifi size={22}/><h2 className="text-lg font-bold">Helping subscribers connect</h2></div><div className="mt-4 grid gap-4 sm:grid-cols-2"><section><h3 className="font-semibold">PPPoE customer</h3><p className="mt-2 text-sm opacity-80">Give the customer their generated network username and password privately. Enter those credentials in the customer router's PPPoE WAN settings; do not share your ISP's router API credentials.</p><Link className="mt-2 inline-block text-sm text-signal-600 underline dark:text-signal-300" href="/access">Manage connections</Link></section><section><h3 className="font-semibold">Hotspot customer</h3><p className="mt-2 text-sm opacity-80">Ask the customer to join the correct WiFi network, open the trusted captive portal and buy a package or redeem a voucher. Use the configured HTTPS login URL and confirm their payment and expiry.</p><Link className="mt-2 inline-block text-sm text-signal-600 underline dark:text-signal-300" href="/routers">Locate hotspot portal</Link></section></div></Card>
      <Card><h2 className="font-semibold">Switch back to the simulator</h2><p className="mt-2 text-sm opacity-80">Stop the hardware-check project, then restart your original lab. Never delete either database volume just to switch modes.</p><CopyCommand value={"sudo docker compose -p sokoni-router-check -f docker-compose.yml -f compose.router-check.yml stop\nsudo docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml up -d"}/></Card>
    </main></>;
}
