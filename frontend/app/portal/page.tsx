"use client";
import { useState } from "react";
import { Wifi } from "lucide-react";
import { Card, Button, Input, Badge } from "@/components/ui/core";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { api } from "@/lib/api";
import { formatKes, formatDate } from "@/lib/utils";
type Payment={id:string;amount:string;status:string;createdAt:string;mpesaReceiptNumber?:string;externalReference?:string};
type Account={simulated?:boolean;username:string;mode:string;eligible:boolean;enabledOnRouter:boolean;expiresAt?:string;syncError?:string;package:{name:string;price:string};payments:Payment[]};
const errorMessage=(e:unknown)=>(e as {response?:{data?:{error?:string}}})?.response?.data?.error||"Request failed. Please try again.";
export default function CustomerPortalPage(){
 const [credentials,setCredentials]=useState({username:"",password:""});
 const [account,setAccount]=useState<Account|null>(null);
 const [email,setEmail]=useState("");const [error,setError]=useState("");const [notice,setNotice]=useState("");const [busy,setBusy]=useState(false);
 const lookup=async()=>{setBusy(true);setError("");try{const {data}=await api.post("/portal/lookup",credentials);setAccount(data.data);}catch(e){setError(errorMessage(e));setAccount(null);}finally{setBusy(false);}};
 const renew=async()=>{setBusy(true);setError("");setNotice("");try{const {data}=await api.post("/portal/renew",{...credentials,email});window.location.assign(data.data.authorizationUrl);}catch(e){setError(errorMessage(e));}finally{setBusy(false);}};
 return <div className="min-h-screen bg-signal-mesh bg-mist-50 dark:bg-ink-900">
 <header className="flex items-center justify-between px-6 py-4"><span className="flex items-center gap-2 font-display font-bold"><Wifi size={22}/> My Internet</span><ThemeToggle/></header>
 <main className="mx-auto max-w-xl space-y-4 px-4 py-8">
 {!account?<Card><h1 className="mb-2 font-display text-xl font-semibold">Manage your internet connection</h1><p className="mb-4 text-sm opacity-70">Use the network username and password supplied by your ISP.</p><form className="space-y-3" onSubmit={e=>{e.preventDefault();void lookup();}}><label className="block text-sm">Connection username<Input value={credentials.username} onChange={e=>setCredentials({...credentials,username:e.target.value})}/></label><label className="block text-sm">Network password<Input type="password" value={credentials.password} onChange={e=>setCredentials({...credentials,password:e.target.value})}/></label><Button className="w-full" type="submit" disabled={busy||!credentials.username||!credentials.password}>View account</Button></form></Card>:<>
 <Card><div className="flex justify-between"><Badge>{account.mode}</Badge><Button variant="ghost" onClick={()=>{setAccount(null);setCredentials({username:"",password:""});setNotice("");}}>Sign out</Button></div><h1 className="mt-3 font-display text-2xl font-bold">{account.package.name}</h1><p className="mt-2 text-sm">{account.eligible&&account.enabledOnRouter&&!account.syncError?account.simulated?"Simulated access enabled":"Access enabled":account.eligible?"Provisioning / pending router sync":"Access inactive"}</p><p className="text-sm opacity-70">{account.expiresAt?`Expiry: ${formatDate(account.expiresAt)}`:"Not paid"}</p>
 <div className="mt-5 space-y-2"><label className="block text-sm">Email for Paystack receipt<Input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label><Button className="w-full" disabled={busy||!email} onClick={renew}>Pay with Paystack · {formatKes(account.package.price)}</Button><Button className="w-full" variant="outline" disabled={busy} onClick={lookup}>Refresh payment and access status</Button></div></Card>
 <Card><h2 className="mb-3 font-semibold">Payment history</h2>{account.payments.map(p=><div key={p.id} className="flex items-center justify-between border-t border-mist-200 py-3 text-sm dark:border-ink-700"><div>{formatDate(p.createdAt)}<p className="text-xs opacity-70">{p.externalReference||p.mpesaReceiptNumber||p.status}</p></div><div>{formatKes(p.amount)} <Badge tone={p.status==="COMPLETED"?"success":"neutral"}>{p.status}</Badge></div></div>)}{!account.payments.length&&<p className="text-sm opacity-70">No payments yet.</p>}</Card></>}
 {error&&<p role="alert" className="text-sm text-danger">{error}</p>}{notice&&<p role="status" className="text-sm text-signal-600">{notice}</p>}
 </main></div>;
}
