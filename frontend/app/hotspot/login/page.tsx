"use client";
import { useEffect, useState } from "react";
import { Wifi } from "lucide-react";
import { Button, Input } from "@/components/ui/core";
import { api } from "@/lib/api";
import { formatKes } from "@/lib/utils";
type Plan = {id: string; name: string; price: string; validityMinutes: number; downloadSpeedKbps: number; uploadSpeedKbps: number};
type Status = {state:string; simulated?:boolean;authorizationUrl?:string; expiresAt?:string; username?:string; password?:string; loginUrl?:string};
const message = (e: unknown) => (e as {response?: {data?: {error?: string}}})?.response?.data?.error || "Unable to contact the billing service.";
const createToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2,"0")).join("");

export default function CaptivePortalPage() {
  const [routerId, setRouterId] = useState("");
  const [name, setName] = useState("Internet access");
  const [loginUrl,setLoginUrl]=useState("");
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selected, setSelected] = useState("");
  const [mode, setMode] = useState<"purchase"|"redeem"|"login">("purchase");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [simulated,setSimulated] = useState(false);
  const [code, setCode] = useState("");
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("router") || "";
    setRouterId(id);
    if (!id) {setError("Open this page from your network's hotspot."); return;}
    api.get(`/hotspot/${encodeURIComponent(id)}/packages`).then(({data}) => {setName(data.data.name); setSimulated(!!data.data.simulated); setLoginUrl(data.data.loginUrl); setPlans(data.data.packages); setSelected(data.data.packages[0]?.id || "");}).catch(e=>setError(message(e)));
    setToken(sessionStorage.getItem(`hotspot-token:${id}`) || "");
  }, []);
  useEffect(() => {
    if (!routerId || !token || ["READY","FAILED","EXPIRED"].includes(status?.state || "")) return;
    let stopped = false;
    const poll = async () => {
      try {const {data} = await api.post(`/hotspot/${encodeURIComponent(routerId)}/status`, {token}); if(!stopped) setStatus(data.data);} catch(e) {if(!stopped) setError(message(e));}
    };
    void poll(); const timer = setInterval(poll, 10000);
    return () => {stopped = true; clearInterval(timer);};
  }, [routerId, token, status?.state]);
  const submit = async () => {
    setLoading(true); setError(""); setStatus(null);
    try {
      const value = createToken();
      sessionStorage.setItem(`hotspot-token:${routerId}`, value); setToken(value);
      const {data} = await api.post(`/hotspot/${encodeURIComponent(routerId)}/${mode}`, mode==="purchase" ? {packageId:selected, phone,email, token:value} : {code, token:value});
      if(mode==="purchase") window.location.assign(data.data.authorizationUrl);
    } catch(e) {
      const code = (e as {response?:{status?:number}})?.response?.status;
      setError(message(e));
      if (code && code >= 400 && code < 500 && (mode==="redeem" || code !== 409)) {
        sessionStorage.removeItem(`hotspot-token:${routerId}`); setToken(""); setStatus(null);
      }
    } finally {setLoading(false);}
  };
  const reset = () => {
    sessionStorage.removeItem(`hotspot-token:${routerId}`); setToken(""); setStatus(null); setError("");
  };
  const active = !!token;
  const label: Record<string,string> = {NOT_FOUND:"No purchase found yet. Please wait for the request to finish.", WAITING:"Preparing checkout. Contact your operator if this remains pending.", PAYMENT_PENDING:"Waiting for verified payment.", PROVISIONING:"Payment or voucher accepted. Preparing your router access.", FAILED:"Payment was unsuccessful.", EXPIRED:"Your access is expired or suspended.", READY:"Access is ready."};
  return <div className="min-h-screen bg-signal-mesh bg-ink-950 px-4 py-10 text-mist-50">
    <main className="mx-auto max-w-md space-y-5">
      <header className="text-center"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-signal-500 text-ink-950"><Wifi size={28}/></div><h1 className="font-display text-2xl font-bold">{name}</h1><p className="mt-2 text-sm text-mist-200/70">Choose a package or redeem your prepaid voucher.</p></header>
      {!active && <div className="grid grid-cols-3 gap-2"><Button variant={mode==="purchase"?"primary":"outline"} onClick={()=>setMode("purchase")}>Pay online</Button><Button variant={mode==="redeem"?"primary":"outline"} onClick={()=>setMode("redeem")}>Voucher</Button><Button variant={mode==="login"?"primary":"outline"} onClick={()=>setMode("login")}>Sign in</Button></div>}
      {!active && mode==="purchase" && <div className="grid grid-cols-2 gap-2">{plans.map(p=><button key={p.id} type="button" className={`rounded-xl border p-3 text-left ${selected===p.id?"border-signal-500 bg-signal-500/10":"border-ink-600 bg-ink-800/60"}`} onClick={()=>setSelected(p.id)}><p className="font-semibold">{p.name}</p><p className="mt-1 text-xl font-bold text-signal-300">{formatKes(p.price)}</p><p className="mt-1 text-xs opacity-70">{Math.round(p.downloadSpeedKbps/1000*10)/10} Mbps · {p.validityMinutes} min</p></button>)}{!plans.length && <p className="col-span-2 text-center text-sm opacity-70">No packages available.</p>}</div>}
      <div className="rounded-xl border border-ink-600 bg-ink-900 p-5 space-y-4">
        {!active && mode==="login" && loginUrl && !simulated && <form method="post" action={loginUrl} className="space-y-3"><label className="block text-sm">Username<Input name="username" required className="mt-2 bg-ink-800 text-mist-50"/></label><label className="block text-sm">Password<Input name="password" required type="password" className="mt-2 bg-ink-800 text-mist-50"/></label><Button className="w-full" type="submit">Connect to internet</Button></form>}
        {!active && mode!=="login" && (mode==="purchase" ? <><label className="block text-sm">Mobile number<Input className="mt-2 bg-ink-800 text-mist-50" value={phone} placeholder="07XX XXX XXX" onChange={e=>setPhone(e.target.value)} inputMode="tel"/></label><label className="block text-sm">Email for Paystack receipt<Input type="email" className="mt-2 bg-ink-800 text-mist-50" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label></> : <label className="block text-sm">Voucher code<Input className="mt-2 bg-ink-800 text-mist-50" value={code} placeholder="Enter voucher" onChange={e=>setCode(e.target.value.toUpperCase())}/></label>)}
        {!active && mode!=="login" && <Button className="w-full" disabled={!routerId || loading || (mode==="purchase"? !selected || !phone || !email : !code)} onClick={submit}>{loading?"Please wait…":mode==="purchase"?"Pay with Paystack":"Redeem voucher"}</Button>}
        {active && <p role="status" className="text-center text-sm">{status ? label[status.state] : "Checking your access…"}</p>}
        {status?.authorizationUrl && <Button className="w-full" onClick={()=>window.location.assign(status.authorizationUrl!)}>Resume checkout</Button>}
        {simulated && <p className="text-sm text-signal-300">Laptop lab: simulated router only. No actual internet access.</p>}
        {status?.state==="READY" && status.simulated && <p className="text-sm text-signal-300">Simulated access successfully provisioned.</p>}
        {status?.state==="READY" && status.loginUrl && !status.simulated && <form action={status.loginUrl} method="post" className="space-y-3">
          <input type="hidden" name="username" value={status.username}/><input type="hidden" name="password" value={status.password}/>
          <Button type="submit" className="w-full">Connect to internet</Button>
          <p className="break-all text-xs opacity-70">Username: {status.username}<br/>Password: {status.password}</p><p className="text-xs opacity-70">Save these privately for reconnection. Your router will verify these credentials and complete the login.</p>
        </form>}
        {active && ["FAILED","EXPIRED"].includes(status?.state || "") && <Button variant="outline" className="w-full" onClick={reset}>Start a new purchase</Button>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      </div>
      <p className="text-center text-xs text-mist-200/50">Sokoni Net · <a className="underline" href="/portal">Manage existing connection</a></p>
    </main>
  </div>;
}
