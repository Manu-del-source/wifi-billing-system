"use client";

import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, CreditCard, ShieldCheck, Wifi } from "lucide-react";
import { Button, Card, Input } from "@/components/ui/core";
import { api } from "@/lib/api";
import { formatDate, formatKes } from "@/lib/utils";
type Plan={id:string;name:string;price:string;validityMinutes:number;downloadSpeedKbps:number;uploadSpeedKbps:number};
type View={plans:Plan[];assignedPlanId:string;expiresAt?:string;active:boolean;ready:boolean;restricted:boolean;simulated:boolean;ispName:string;
  payment?:{id:string;amount:string;status:string;accessPackageId?:string|null}|null};
type Session={token:string;paymentId?:string};
const errorMessage=(e:unknown)=>(e as {response?:{data?:{error?:string}}})?.response?.data?.error||"Unable to contact the renewal service.";
const paymentPending=(v:View|null)=>v?.payment && ["PENDING","PROCESSING"].includes(v.payment.status);
const duration=(minutes:number)=>minutes%1440===0?`${minutes/1440} day${minutes===1440?"":"s"}`:minutes%60===0?`${minutes/60} hour${minutes===60?"":"s"}`:`${minutes} min`;

export default function RenewalPage(){
  const [router,setRouter]=useState("");
  const [isp,setIsp]=useState("Sokoni Net");
  const [support,setSupport]=useState("");
  const [simulated,setSimulated]=useState(false);
  const [phone,setPhone]=useState("");
  const [password,setPassword]=useState("");
  const [email,setEmail]=useState("");
  const [session,setSession]=useState<Session|null>(null);
  const [view,setView]=useState<View|null>(null);
  const [selected,setSelected]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const store=(id:string,value:Session|null)=>{
    if(value) sessionStorage.setItem(`renewal:${id}`,JSON.stringify(value));
    else sessionStorage.removeItem(`renewal:${id}`);
    setSession(value);
  };
  useEffect(()=>{
    const id=new URLSearchParams(window.location.search).get("router")||"";
    setRouter(id);
    if(!id){setError("Open the renewal link supplied by your ISP.");return;}
    api.get(`/renewal/${encodeURIComponent(id)}/info`).then(({data})=>{
      setIsp(data.data.ispName);setSupport(data.data.supportPhone);setSimulated(data.data.simulated);
    }).catch(e=>setError(errorMessage(e)));
    try{
      const saved=sessionStorage.getItem(`renewal:${id}`);
      if(saved){const parsed=JSON.parse(saved);if(typeof parsed.token==="string")setSession(parsed);}
    }catch{sessionStorage.removeItem(`renewal:${id}`);}
  },[]);
  useEffect(()=>{
    if(!router||!session)return;
    let done=false;
    const check=async()=>{
      try{
        const {data}=await api.post(`/renewal/${router}/status`,session);
        if(done)return;
        const next:View=data.data;
        setView(next);setSimulated(next.simulated);
        setSelected(old=>next.payment?.accessPackageId&&["PENDING","PROCESSING"].includes(next.payment.status)&&next.plans.some(p=>p.id===next.payment!.accessPackageId)
          ?next.payment.accessPackageId:next.plans.some(p=>p.id===old)?old:next.plans.find(p=>p.id===next.assignedPlanId)?.id||next.plans[0]?.id||"");
      }catch(e){
        if(done)return;
        setError(errorMessage(e));
        if((e as {response?:{status?:number}}).response?.status===401){store(router,null);setView(null);}
      }
    };
    void check();const timer=setInterval(check,10000);
    return()=>{done=true;clearInterval(timer);};
  },[router,session]);
  const identify=async()=>{
    setBusy(true);setError("");
    try{
      const {data}=await api.post(`/renewal/${router}/lookup`,{phone,password});
      const {token,...next}=data.data as View&{token:string};
      setView(next);setSimulated(next.simulated);setPassword("");
      setSelected(next.payment?.accessPackageId||next.plans.find(p=>p.id===next.assignedPlanId)?.id||next.plans[0]?.id||"");
      store(router,{token});
    }catch(e){setError(errorMessage(e));}finally{setBusy(false);}
  };
  const checkout=async()=>{
    if(!session)return;
    setBusy(true);setError("");
    try{
      const {data}=await api.post(`/renewal/${router}/checkout`,{token:session.token,packageId:selected,email});
      store(router,{token:session.token,paymentId:data.data.paymentId});
      window.location.assign(data.data.authorizationUrl);
    }catch(e){setError(errorMessage(e));}finally{setBusy(false);}
  };
  const reset=()=>{store(router,null);setView(null);setPhone("");setPassword("");setSelected("");setEmail("");setError("");};
  const plan=view?.plans.find(p=>p.id===selected);
  const paid=view?.payment?.status==="COMPLETED";
  const pending=paymentPending(view);
  const restored=paid&&view?.ready;
  return <div className="min-h-screen bg-mist-50 px-4 pb-12 pt-8 text-ink-950 dark:bg-ink-950 dark:text-mist-50 sm:pt-16">
    <main className="mx-auto max-w-lg space-y-5">
      <header className="flex items-center justify-between border-b border-mist-200 pb-5 dark:border-ink-700">
        <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-signal-500 text-ink-950"><Wifi size={24}/></div><div><h1 className="font-display text-xl font-bold">{isp}</h1><p className="text-xs opacity-65">Internet renewal</p></div></div>
        {session&&<button onClick={reset} className="text-sm underline">Sign out</button>}
      </header>
      {simulated&&<p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">Laptop lab · No real internet service or live payments.</p>}
      {!session?<Card>
        <h2 className="font-display text-2xl font-bold">Renew your internet</h2>
        <p className="mb-5 mt-2 text-sm opacity-70">Enter the phone number registered with your provider and your connection password.</p>
        <form className="space-y-4" onSubmit={e=>{e.preventDefault();void identify();}}>
          <label className="block text-sm font-medium">Registered mobile number<Input className="mt-1" inputMode="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} required placeholder="07XX XXX XXX"/></label>
          <label className="block text-sm font-medium">Connection password<Input className="mt-1" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>
          <Button type="submit" className="w-full" disabled={!router||busy||!phone||!password}>{busy?"Verifying…":"Continue to packages"} <ArrowRight size={16}/></Button>
        </form>
      </Card>:!view?<Card><p role="status">Checking your connection…</p></Card>:<>
        {restored?<Card><div className="flex gap-3 items-center"><CheckCircle2 className="text-signal-600" size={30}/><div><h2 className="font-display text-xl font-bold">{simulated?"Simulated service restored":"Renewal complete"}</h2><p className="text-sm opacity-70">Valid until {view.expiresAt?formatDate(view.expiresAt):"—"}</p></div></div><p className="mt-4 text-sm">Your payment has been verified and the router configuration is updated. Your router may need a moment to reconnect.</p></Card>:
          <Card><p className="mb-2 text-xs font-semibold uppercase tracking-wide opacity-60">Connection status</p>
          <h2 className="font-display text-xl font-bold">{paid?"Payment verified · restoring service":pending?"Payment awaiting verification":view.active?"Your internet package is active":view.restricted?"Internet expired · renewal access only":"Renew your internet access"}</h2>
          {view.expiresAt&&<p className="mt-2 text-sm opacity-70">{view.active?"Valid until":"Previous expiry"}: {formatDate(view.expiresAt)}</p>}
          {(paid||pending)&&<p role="status" className="mt-2 text-sm opacity-80">Checking payment and router status automatically. Do not pay twice.</p>}
          {view.payment?.status==="FAILED"&&<p className="mt-2 text-sm text-danger">The last payment was unsuccessful. You may select a package and try again.</p>}</Card>}
        {!paid&&<Card><h2 className="font-display text-lg font-semibold">Choose your package</h2><p className="mt-1 mb-4 text-sm opacity-65">Available durations at your existing connection speed.</p>
          <div className="space-y-2">{view.plans.map(p=><button type="button" key={p.id} disabled={!!pending} onClick={()=>setSelected(p.id)} className={`w-full rounded-xl border p-4 text-left transition-colors ${p.id===selected?"border-signal-600 bg-signal-500/10":"border-mist-200 dark:border-ink-700"}`}>
            <div className="flex items-center justify-between gap-2"><span className="font-semibold">{p.name}</span><span className="text-lg font-bold tabular-nums">{formatKes(p.price)}</span></div>
            <p className="mt-1 text-xs opacity-65">{duration(p.validityMinutes)} · {p.downloadSpeedKbps/1000} Mbps down / {p.uploadSpeedKbps/1000} Mbps up</p></button>)}</div>
          {!view.plans.length&&<p className="text-sm">No compatible package is available. Please contact your ISP.</p>}
          <form onSubmit={e=>{e.preventDefault();void checkout();}} className="mt-5 space-y-3">
            <label className="block text-sm font-medium">Email for payment receipt<Input className="mt-1" type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>
            <Button className="w-full" type="submit" disabled={busy||!plan||!email}><CreditCard size={18}/> {busy?"Opening checkout…":pending?"Resume Paystack checkout":`Pay ${plan?formatKes(plan.price):""} with Paystack`}</Button>
          </form>
        </Card>}
      </>}
      {error&&<p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p>}
      <footer className="space-y-2 text-center text-sm opacity-75">
        {support&&<p>Need help? <a className="font-semibold underline" href={`tel:${support.replace(/[^+0-9]/g,"")}`}>{support}</a></p>}
        <p className="flex items-center justify-center gap-2 text-xs"><ShieldCheck size={15}/> Payments verified securely through Paystack</p>
      </footer>
    </main>
  </div>;
}
