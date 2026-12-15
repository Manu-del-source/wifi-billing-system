"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { HelpCircle } from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { Card, Button, Input, Badge } from "@/components/ui/core";
import { api } from "@/lib/api";
type Settings = {pppLocalAddress: string; pppRemotePool: string; hotspotServer: string; hotspotLoginUrl: string; pppRenewalEnabled:boolean};
type RouterDevice = {id: string; name: string; host: string; status:string; useTls:boolean} & Partial<Settings>;
const blank: Settings = {pppLocalAddress:"", pppRemotePool:"", hotspotServer:"", hotspotLoginUrl:"",pppRenewalEnabled:false};
const err = (e: unknown) => (e as {response?: {data?: {error?: string}}})?.response?.data?.error || "Request failed.";
type Session = { ".id": string; name?: string; user?: string; address?: string; uptime?: string };

export default function RoutersPage() {
  const [routers,setRouters]=useState<RouterDevice[]>([]);
  const [form,setForm]=useState({name:"",host:"",apiUsername:"",apiPassword:"",apiPort:"8729",useTls:true,...blank});
  const [editing,setEditing]=useState<string|null>(null);
  const [settings,setSettings]=useState<Settings>(blank);
  const [adding,setAdding]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [sessions,setSessions]=useState<{id:string; hotspot:Session[]; pppoe:Session[]} | null>(null);
  const refresh=async()=>{const {data}=await api.get("/routers");setRouters(data.data);};
  useEffect(()=>{refresh().catch(e=>setError(err(e)));},[]);
  const act=async(fn:()=>Promise<void>)=>{setBusy(true);setError("");setNotice("");try{await fn();}catch(e){setError(err(e));}finally{setBusy(false);}};
  const optional=(s:Settings)=>Object.fromEntries(Object.entries(s).filter(([,v])=>v!=="" && v!==undefined));
  return <><Topbar title="Routers & Network"/><main className="space-y-5 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><Link href="/connection-help" className="inline-flex items-center gap-2 rounded-lg border border-mist-200 px-3 py-2 text-sm font-medium dark:border-ink-600"><HelpCircle size={17}/> Connection guide</Link><Button onClick={()=>setAdding(v=>!v)}>Add MikroTik router</Button></div>
    {error&&<p role="alert" className="text-danger">{error}</p>}{notice&&<p role="status" className="text-sm text-signal-600">{notice}</p>}
    {adding&&<Card><h2 className="mb-4 font-display text-lg font-semibold">Router connection</h2>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Name<Input value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label className="text-sm">Management hostname or IP<Input value={form.host} onChange={e=>setForm({...form,host:e.target.value})}/></label><label className="text-sm">API username<Input value={form.apiUsername} onChange={e=>setForm({...form,apiUsername:e.target.value})}/></label><label className="text-sm">API password<Input type="password" value={form.apiPassword} onChange={e=>setForm({...form,apiPassword:e.target.value})}/></label><label className="text-sm">API port<Input type="number" value={form.apiPort} onChange={e=>setForm({...form,apiPort:e.target.value})}/></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.useTls} onChange={e=>setForm({...form,useTls:e.target.checked,apiPort:e.target.checked?"8729":"8728"})}/> TLS certificate verification</label></div>
      <SettingsFields value={form} onChange={s=>setForm({...form,...s})}/>
      <Button className="mt-4" disabled={busy||!form.name||!form.host||!form.apiUsername||!form.apiPassword} onClick={()=>act(async()=>{const {pppLocalAddress,pppRemotePool,hotspotServer,hotspotLoginUrl,pppRenewalEnabled,...base}=form; await api.post("/routers",{...base,apiPort:Number(form.apiPort),...optional({pppLocalAddress,pppRemotePool,hotspotServer,hotspotLoginUrl,pppRenewalEnabled})});setAdding(false);setForm(v=>({...v,apiPassword:""}));await refresh();})}>Save router</Button>
    </Card>}
    {!routers.length&&<Card><p className="text-sm opacity-70">No routers configured. Add a MikroTik device to begin.</p></Card>}
    <div className="grid gap-4 md:grid-cols-2">{routers.map(r=><Card key={r.id}><div className="flex justify-between gap-2"><div><h2 className="font-semibold">{r.name}</h2><p className="font-mono text-xs opacity-70">{r.host}</p></div><Badge tone={r.status==="ONLINE"?"success":"neutral"}>{r.status}</Badge></div>
    <div className="mt-4 space-y-2 text-sm"><p>PPPoE: {r.pppLocalAddress&&r.pppRemotePool?"Configured":"Not configured"}</p><p>Hotspot: {r.hotspotServer&&r.hotspotLoginUrl?"Configured":"Not configured"}</p>{r.pppLocalAddress&&r.pppRemotePool&&<p><a className="text-signal-600 underline dark:text-signal-300" href={`/renew?router=${r.id}`} target="_blank" rel="noreferrer">Open PPPoE renewal portal</a> · {r.pppRenewalEnabled?"Restricted mode enabled":"Restricted mode off"}</p>}{r.hotspotLoginUrl&&<a className="text-signal-600 underline dark:text-signal-300 break-all" href={`/hotspot/login?router=${r.id}`} target="_blank" rel="noreferrer">Open captive portal</a>}</div>
    <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>act(async()=>{const{data}=await api.post(`/routers/${r.id}/test-connection`);if(data.data.ok)setNotice(data.data.simulated?"Simulator reachable — no physical router was connected":`Router connected: ${data.data.identity||r.name}`);else setError(data.data.error||"Router connection failed. Open Connection guide for help.");await refresh();})}>Test connection</Button>
    <Button size="sm" variant="outline" disabled={busy} onClick={()=>act(async()=>{const {data}=await api.get(`/routers/${r.id}/active-sessions`);setSessions({id:r.id,...data.data});})}>Live sessions</Button>
    <Button size="sm" variant="outline" onClick={()=>{setEditing(r.id);setSettings({...blank,...Object.fromEntries(Object.keys(blank).map(k=>[k,r[k as keyof Settings]??blank[k as keyof Settings]]))});}}>Access settings</Button></div>
    {editing===r.id&&<><SettingsFields value={settings} onChange={setSettings}/><Button className="mt-3" disabled={busy} onClick={()=>act(async()=>{await api.patch(`/routers/${r.id}/access-settings`,optional(settings));setEditing(null);await refresh();})}>Save access settings</Button></>}
    {sessions?.id===r.id&&<div className="mt-4 space-y-3">{(["pppoe","hotspot"] as const).map(type=><div key={type}><h3 className="font-medium">{type.toUpperCase()} ({sessions[type].length})</h3>{sessions[type].map(s=><div key={s[".id"]} className="flex items-center justify-between gap-2 py-1 text-xs"><span>{s.user||s.name} · {s.address} · {s.uptime}</span><Button size="sm" variant="outline" disabled={busy} onClick={()=>act(async()=>{await api.post(`/routers/${r.id}/disconnect-session/${encodeURIComponent(s[".id"])}?type=${type}`); const {data}=await api.get(`/routers/${r.id}/active-sessions`);setSessions({id:r.id,...data.data});})}>Disconnect</Button></div>)}</div>)}</div>}
    </Card>)}</div></main></>;
}
function SettingsFields({value,onChange}:{value:Settings;onChange:(s:Settings)=>void}){
 return <div className="mt-4 grid gap-3 sm:grid-cols-2">
  <label className="text-sm">PPPoE local IP<Input placeholder="10.10.0.1" value={value.pppLocalAddress} onChange={e=>onChange({...value,pppLocalAddress:e.target.value})}/></label>
  <label className="text-sm">PPPoE remote IP pool name<Input placeholder="pppoe-pool" value={value.pppRemotePool} onChange={e=>onChange({...value,pppRemotePool:e.target.value})}/></label>
  <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={value.pppRenewalEnabled} onChange={e=>onChange({...value,pppRenewalEnabled:e.target.checked})}/> Enable restricted PPPoE renewal (only after firewall isolation tests)</label>
  <label className="text-sm">Hotspot server name<Input placeholder="hotspot1" value={value.hotspotServer} onChange={e=>onChange({...value,hotspotServer:e.target.value})}/></label>
  <label className="text-sm">Router HTTPS login URL<Input placeholder="https://login.example.com/login" value={value.hotspotLoginUrl} onChange={e=>onChange({...value,hotspotLoginUrl:e.target.value})}/></label>
 </div>;
}
