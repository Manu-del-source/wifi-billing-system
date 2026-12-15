import {test} from "node:test";
import assert from "node:assert/strict";
import type {Package} from "@prisma/client";
import {validatePlan, extendExpiry, shouldEnable} from "../src/modules/access/access.policy";
import {applyAccess} from "../src/modules/routers/mikrotik.service";

const plan = {isActive:true, authMode:"BOTH", validityMinutes:60, downloadSpeedKbps:10000, uploadSpeedKbps:2000, deviceLimit:1, type:"DAILY"} as Package;
test("fixed-duration dual-mode plans are accepted, unsupported entitlements rejected",()=>{
  validatePlan(plan,"HOTSPOT");validatePlan(plan,"PPPOE");
  assert.throws(()=>validatePlan({...plan,authMode:"HOTSPOT"},"PPPOE"));
  assert.throws(()=>validatePlan({...plan,deviceLimit:3},"PPPOE"));
  assert.throws(()=>validatePlan({...plan,dataCapMb:100},"HOTSPOT"));
  assert.throws(()=>validatePlan({...plan,validityMinutes:null},"PPPOE"));
  assert.throws(()=>validatePlan({...plan,isActive:false},"HOTSPOT"));
});
test("renewal extends unexpired service, but expired service starts now",()=>{
  const now=new Date("2026-12-14T10:00:00Z");
  assert.equal(extendExpiry(new Date("2026-12-14T11:00:00Z"),60,now).toISOString(),"2026-12-14T12:00:00.000Z");
  assert.equal(extendExpiry(new Date("2026-12-14T09:00:00Z"),60,now).toISOString(),"2026-12-14T11:00:00.000Z");
});
test("unpaid, expired, suspended and disabled-tenant accounts cannot enable access",()=>{
  const now=new Date("2026-12-14T10:00:00Z");
  const a={suspended:false,expiresAt:new Date("2026-12-14T10:01:00Z"),customer:{status:"ACTIVE"},router:{tenant:{status:"ACTIVE"}}};
  assert.equal(shouldEnable(a,now),true);
  assert.equal(shouldEnable({...a,expiresAt:null},now),false);
  assert.equal(shouldEnable({...a,expiresAt:now},now),false);
  assert.equal(shouldEnable({...a,suspended:true},now),false);
  assert.equal(shouldEnable({...a,customer:{status:"BLACKLISTED"}},now),false);
  assert.equal(shouldEnable({...a,router:{tenant:{status:"SUSPENDED"}}},now),false);
});

type Row = Record<string,string>;
class RouterFake {
  rows = new Map<string,Row[]>();
  calls: [string,string[]][]=[];
  async write(command:string, args:string[]=[]):Promise<Row[]> {
    this.calls.push([command,args]);
    const path = command.slice(0,command.lastIndexOf("/"));const method = command.split("/").pop();
    const rows = this.rows.get(path)??[];this.rows.set(path,rows);
    const values=Object.fromEntries(args.filter(a=>a.startsWith("=")).map(a=>{const i=a.indexOf("=",1);return [a.slice(1,i),a.slice(i+1)]}));
    if (method==="print") return rows.filter(row=>args.filter(v=>v.startsWith("?")).every(v=>{const i=v.indexOf("=");return row[v.slice(1,i)]===v.slice(i+1)}));
    if (method==="add") rows.push({".id":String(rows.length+1),...values});
    if (method==="set") Object.assign(rows.find(row=>row[".id"]===values[".id"])!,values);
    if (method==="remove") rows.splice(rows.findIndex(row=>row[".id"]===values[".id"]),1);
    return [];
  }
}
const router={host:"router.example",apiPort:8729,apiUsername:"billing",apiPasswordEnc:"",useTls:true,pppLocalAddress:"10.0.0.1",pppRemotePool:"pool",hotspotServer:"hs"};
const base={id:"test-account",username:"test-user",password:"test-password",enabled:true,deviceLimit:1,downloadKbps:10000,uploadKbps:2000,remainingSeconds:3600};
test("PPPoE upserts idempotently, applies speed and only-one, disables and disconnects on expiry",async()=>{
  const api=new RouterFake(), params={...base,mode:"PPPOE" as const};
  await applyAccess(api,router,params);await applyAccess(api,router,params);
  assert.equal(api.rows.get("/ppp/secret")!.length,1);
  assert.equal(api.rows.get("/ppp/secret")![0].service,"pppoe");
  const profile=api.rows.get("/ppp/profile")![0];
  assert.equal(profile["rate-limit"],"2000k/10000k");assert.equal(profile["only-one"],"yes");assert.equal(profile["remote-address"],"pool");
  api.rows.set("/ppp/active",[{".id":"1",name:base.username},{".id":"2",name:"someone-else"}]);
  await applyAccess(api,router,{...params,enabled:false});
  assert.equal(api.rows.get("/ppp/secret")![0].disabled,"yes");
  assert.equal(api.rows.get("/ppp/active")!.length,1);
  await applyAccess(api,router,params);assert.equal(api.rows.get("/ppp/secret")![0].disabled,"no");
});
test("Hotspot provisions server, speed, shared user count; disables and clears only account cookies",async()=>{
  const api=new RouterFake(),params={...base,mode:"HOTSPOT" as const,deviceLimit:2};
  await applyAccess(api,router,params);
  assert.equal(api.rows.get("/ip/hotspot/user")![0].server,"hs");
  assert.equal(api.rows.get("/ip/hotspot/user/profile")![0]["shared-users"],"2");
  api.rows.set("/ip/hotspot/active",[{".id":"1",user:base.username}]);api.rows.set("/ip/hotspot/cookie",[{".id":"1",user:base.username},{".id":"2",user:"other"}]);
  await applyAccess(api,router,{...params,enabled:false});
  assert.equal(api.rows.get("/ip/hotspot/user")![0].disabled,"yes");assert.equal(api.rows.get("/ip/hotspot/active")!.length,0);assert.equal(api.rows.get("/ip/hotspot/cookie")!.length,1);
});
test("never alters a local user it does not own",async()=>{
  const api=new RouterFake();api.rows.set("/ppp/secret",[{".id":"5",name:base.username,comment:"operator-owned"}]);
  await assert.rejects(applyAccess(api,router,{...base,mode:"PPPOE"}),/collision/);
  assert.equal(api.calls.filter(([c])=>c.endsWith("/set")||c.endsWith("/add")).length,0);
});

test("expired PPPoE switches only to a preconfigured isolated profile and renewal reauthenticates",async()=>{
  const api=new RouterFake(),params={...base,mode:"PPPOE" as const};
  const restrictedProfile={".id":"99",name:"sokoni-renewal","interface-list":"sokoni-renewal","use-ipv6":"no","use-mpls":"no","only-one":"yes","remote-address":"blocked-pool","local-address":"10.2.0.1"};
  api.rows.set("/ppp/profile",[restrictedProfile]);
  await applyAccess(api,router,params);
  api.rows.set("/ppp/active",[{".id":"1",name:base.username},{".id":"2",name:"someone-else"}]);
  await applyAccess(api,router,{...params,enabled:false,renewalOnly:true});
  assert.equal(api.rows.get("/ppp/secret")![0].profile,"sokoni-renewal");
  assert.equal(api.rows.get("/ppp/secret")![0].disabled,"no");
  assert.equal(api.rows.get("/ppp/active")!.length,1);
  api.rows.get("/ppp/active")!.push({".id":"3",name:base.username});
  await applyAccess(api,router,params);
  assert.equal(api.rows.get("/ppp/secret")![0].profile,"sn-"+base.id);
  assert.equal(api.rows.get("/ppp/active")!.length,1);
  assert.deepEqual(api.rows.get("/ppp/profile")![0],restrictedProfile);
});
test("missing or unsafe renewal profile fails closed; hotspot cannot use PPPoE renewal",async()=>{
  const api=new RouterFake(),params={...base,mode:"PPPOE" as const};
  await applyAccess(api,router,params);
  api.rows.set("/ppp/active",[{".id":"1",name:base.username}]);
  await assert.rejects(applyAccess(api,router,{...params,enabled:false,renewalOnly:true}),/unsafe/);
  assert.equal(api.rows.get("/ppp/secret")![0].disabled,"yes");
  assert.equal(api.rows.get("/ppp/active")!.length,0);
  await applyAccess(api,router,{...params,mode:"HOTSPOT"});
  await applyAccess(api,router,{...params,mode:"HOTSPOT",enabled:false,renewalOnly:true});
  assert.equal(api.rows.get("/ip/hotspot/user")![0].disabled,"yes");
});

test("router connection help classifies failures without revealing raw exception details",async()=>{
  const {connectionDiagnostic}=await import("../src/modules/routers/connection-diagnostics");
  const cases:[string,string][]=[
    ["Lab can only use the simulated router","SIMULATOR_ONLY"],["Simulator disabled","SIMULATOR_DISABLED"],
    ["Router is not in the configured allowlist","HOST_NOT_ALLOWED"],["Router API requires TLS or a private encrypted management tunnel","SECURE_TRANSPORT_REQUIRED"],
    ["self-signed certificate in certificate chain","CERTIFICATE"],["invalid user name or password (6)","AUTHENTICATION"],
    ["not enough permissions","PERMISSION"],["connect ECONNREFUSED 192.168.88.1:8729","CONNECTION_REFUSED"],
    ["Router operation timed out","TIMEOUT"],["getaddrinfo ENOTFOUND router.example.test","UNREACHABLE"],
    ["password=super-secret unknown upstream error","UNKNOWN"],
  ];
  for(const [message,code] of cases){
    const result=connectionDiagnostic(new Error(message));
    assert.equal(result.code,code);
    assert.ok(result.message.length>0);
    assert.ok(!result.message.includes("super-secret"));
  }
});

test("router test marks simulator success and refuses physical network operations in simulator mode",async()=>{
  const {testConnection}=await import("../src/modules/routers/mikrotik.service");
  const before=process.env.ROUTER_SIMULATOR;
  try {
    process.env.ROUTER_SIMULATOR="true";
    const simulated=await testConnection({...router,host:"simulated-router.local"});
    assert.equal(simulated.ok,true);assert.equal(simulated.simulated,true);
    assert.equal((await testConnection(router)).code,"SIMULATOR_ONLY");
    process.env.ROUTER_SIMULATOR="false";
    assert.equal((await testConnection({...router,host:"simulated-router.local"})).code,"SIMULATOR_DISABLED");
  }finally{
    if(before===undefined)delete process.env.ROUTER_SIMULATOR;else process.env.ROUTER_SIMULATOR=before;
  }
});
