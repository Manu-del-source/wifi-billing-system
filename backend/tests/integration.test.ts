import {test, after, before} from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "crypto";
import jwt from "jsonwebtoken";
import {prisma} from "../src/config/prisma";
import {env} from "../src/config/env";
import {createApp} from "../src/app";
import {createAccount} from "../src/modules/access/access.service";
import {completePayment,verifyStk} from "../src/modules/payments/settlement.service";
import {encryptSecret} from "../src/utils/crypto";
import type {Server} from "http";

if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test")) throw new Error("Use a dedicated *_test PostgreSQL database");
const suffix=randomBytes(5).toString("hex");
let tenantId:string, otherId:string, customerId:string, routerId:string, pkgId:string, accountId:string, adminToken:string, otherToken:string, server:Server, base:string;
const tokenFor=async(tenantId:string)=>{
  const user=await prisma.user.create({data:{tenantId,email:`${tenantId}@example.test`,fullName:"Test admin",role:"ADMIN",passwordHash:"unused"}});
  return jwt.sign({userId:user.id,tenantId,role:"ADMIN"},env.jwt.accessSecret,{expiresIn:"1h"});
};
before(async()=>{
  const tenant=await prisma.tenant.create({data:{name:"Test ISP",slug:`test-${suffix}`,contactEmail:"test@example.test",contactPhone:"254700000000",status:"ACTIVE"}});
  const other=await prisma.tenant.create({data:{name:"Other ISP",slug:`other-${suffix}`,contactEmail:"test@example.test",contactPhone:"254700000000",status:"ACTIVE"}});
  tenantId=tenant.id;otherId=other.id;
  adminToken=await tokenFor(tenantId);otherToken=await tokenFor(otherId);
  const customer=await prisma.customer.create({data:{tenantId,fullName:"Test Subscriber",phone:"254712345678",status:"ACTIVE"}});customerId=customer.id;
  const router=await prisma.router.create({data:{tenantId,name:"Test Router",host:"router.test",apiUsername:"billing",apiPasswordEnc:encryptSecret("fake"),pppLocalAddress:"10.0.0.1",pppRemotePool:"pool",hotspotServer:"hs",hotspotLoginUrl:"https://wifi.example.test/login"}});routerId=router.id;
  const pkg=await prisma.package.create({data:{tenantId,name:"Dual Plan",type:"DAILY",authMode:"BOTH",price:50,validityMinutes:60,uploadSpeedKbps:2000,downloadSpeedKbps:10000}});pkgId=pkg.id;
  accountId=(await prisma.$transaction(tx=>createAccount(tx,{tenantId,customerId,routerId,packageId:pkgId,mode:"PPPOE"}))).id;
  server=createApp().listen(0,"127.0.0.1");await new Promise<void>(resolve=>server.once("listening",resolve));
  const address=server.address();if(!address||typeof address==="string")throw new Error("No server port");base=`http://127.0.0.1:${address.port}/api`;
});
after(async()=>{
  if(server)await new Promise<void>(resolve=>server.close(()=>resolve()));
  // Only delete records inserted by this test, never other tenant data.
  if(tenantId){
    await prisma.subscription.deleteMany({where:{customer:{tenantId}}});
    await prisma.payment.deleteMany({where:{tenantId}});
    await prisma.accessAccount.deleteMany({where:{customer:{tenantId}}});
    await prisma.tenant.deleteMany({where:{id:{in:[tenantId,otherId]}}});
  }
  await prisma.$disconnect();
});
const post=(path:string,body:unknown,auth?:string)=>fetch(base+path,{method:"POST",headers:{"Content-Type":"application/json",...(auth?{Authorization:`Bearer ${auth}`}:{})},body:JSON.stringify(body)});
test("manual payment approval credits exactly once even under duplicate concurrent requests",async()=>{
  const response=await post("/payments/manual",{accountId,method:"CASH"},adminToken);assert.equal(response.status,201);
  const {data:payment}=await response.json() as {data:{id:string}};
  const [a,b]=await Promise.all([post(`/payments/${payment.id}/approve`,{},adminToken),post(`/payments/${payment.id}/approve`,{},adminToken)]);
  assert.deepEqual([a.status,b.status].sort(),[200,409]);
  assert.equal(await prisma.subscription.count({where:{paymentId:payment.id}}),1);
  const account=await prisma.accessAccount.findUniqueOrThrow({where:{id:accountId}});
  assert.ok(account.expiresAt && account.expiresAt.getTime()>Date.now());
});
test("two different successful payments renew serially without losing time",async()=>{
  const a=await prisma.accessAccount.findUniqueOrThrow({where:{id:accountId}});
  const p=await Promise.all([1,2].map(()=>prisma.payment.create({data:{tenantId,customerId,accessAccountId:accountId,accessMinutes:60,method:"CASH",amount:50}})));
  await Promise.all(p.map(payment=>completePayment(payment.id)));
  const renewed=await prisma.accessAccount.findUniqueOrThrow({where:{id:accountId}});
  assert.equal(renewed.expiresAt!.getTime()-a.expiresAt!.getTime(),120*60_000);
});
test("unverified M-Pesa cannot activate access; verified query credits once",async()=>{
  const p=await prisma.payment.create({data:{tenantId,customerId,accessAccountId:accountId,accessMinutes:60,method:"MPESA_STK",amount:50,mpesaCheckoutRequestId:`checkout-${suffix}`,mpesaMerchantRequestId:`merchant-${suffix}`}});
  const fake={merchantRequestId:p.mpesaMerchantRequestId!,checkoutRequestId:p.mpesaCheckoutRequestId!,resultCode:0,resultDesc:"fake",success:true,amount:50,mpesaReceiptNumber:undefined,transactionDate:undefined,phoneNumber:undefined};
  await verifyStk(p,fake,async()=>({ResponseCode:"0",ResultCode:"0",CheckoutRequestID:"wrong",MerchantRequestID:p.mpesaMerchantRequestId}));
  assert.equal((await prisma.payment.findUniqueOrThrow({where:{id:p.id}})).status,"PENDING");
  const query=async()=>({ResponseCode:"0",ResultCode:"0",CheckoutRequestID:p.mpesaCheckoutRequestId,MerchantRequestID:p.mpesaMerchantRequestId});
  await Promise.all([verifyStk(p,undefined,query),verifyStk(p,undefined,query)]);
  assert.equal((await prisma.payment.findUniqueOrThrow({where:{id:p.id}})).status,"COMPLETED");
  assert.equal(await prisma.subscription.count({where:{paymentId:p.id}}),1);
});
test("another tenant cannot read credentials, suspend or bill a connection",async()=>{
  for(const [path,body] of [[`/access/${accountId}/credentials`,{}],[`/access/${accountId}/suspend`,{suspended:true}],["/payments/manual",{accountId,method:"CASH"}]] as const){
    const res=await post(path,body,otherToken);assert.equal(res.status,404);
  }
  const res=await fetch(base+"/access",{headers:{Authorization:`Bearer ${otherToken}`}});assert.equal(res.status,200);assert.deepEqual((await res.json() as {data:unknown}).data,[]);
});
test("public voucher claim is single-use under race and cannot be redeemed on another tenant",async()=>{
  const code=suffix.toUpperCase()+"AB";
  await prisma.voucher.create({data:{tenantId,packageId:pkgId,code}});
  const otherRouter=await prisma.router.create({data:{tenantId:otherId,name:"Other Router",host:"other.test",apiUsername:"billing",apiPasswordEnc:encryptSecret("fake"),hotspotServer:"other",hotspotLoginUrl:"https://other.example.test/login"}});
  const wrong=await post(`/hotspot/${otherRouter.id}/redeem`,{code,token:randomBytes(32).toString("hex")});
  assert.equal(wrong.status,404);
  const tokens=[randomBytes(32).toString("hex"),randomBytes(32).toString("hex")];
  const responses=await Promise.all(tokens.map(token=>post(`/hotspot/${routerId}/redeem`,{code,token})));
  assert.equal(responses.filter(r=>r.status===201).length,1);
  assert.equal(await prisma.accessAccount.count({where:{routerId,mode:"HOTSPOT"}}),1);
  const index=responses.findIndex(r=>r.status===201);
  const status=await post(`/hotspot/${routerId}/status`,{token:tokens[index]});
  const result=await status.json() as {data:{state:string;password?:string}};
  assert.equal(result.data.state,"PROVISIONING");assert.equal(result.data.password,undefined);
});

test("Paystack verifies mode, reference, currency and amount, then credits once; not manually approvable",async()=>{
  process.env.PAYSTACK_MODE="test";process.env.PAYSTACK_SECRET_KEY="sk_test_fake";
  process.env.PAYSTACK_TENANT_ID=tenantId;process.env.PAYSTACK_RETURN_ORIGIN="http://localhost:8080";
  const {verifyPaystack}=await import("../src/modules/payments/paystack.service");
  const p=await prisma.payment.create({data:{tenantId,customerId,accessAccountId:accountId,accessMinutes:60,
    method:"PAYSTACK",amount:50,paystackMode:"test",paystackReference:"sn-paystack-"+suffix}});
  assert.equal((await post(`/payments/${p.id}/approve`,{},adminToken)).status,409);
  const valid={reference:p.paystackReference!,status:"success",amount:5000,currency:"KES",domain:"test"};
  for(const invalid of [{amount:4999},{currency:"USD"},{reference:"wrong"},{domain:"live"},{status:"pending"}]) {
    await verifyPaystack(p,async()=>({status:true,data:{...valid,...invalid}}));
    assert.equal((await prisma.payment.findUniqueOrThrow({where:{id:p.id}})).status,"PENDING");
  }
  await Promise.all([verifyPaystack(p,async()=>({status:true,data:valid})),verifyPaystack(p,async()=>({status:true,data:valid}))]);
  assert.equal(await prisma.subscription.count({where:{paymentId:p.id}}),1);
  assert.equal((await prisma.payment.findUniqueOrThrow({where:{id:p.id}})).status,"COMPLETED");
});
test("lab simulator provisions and expires both PPPoE and hotspot without network access",async()=>{
  process.env.ROUTER_SIMULATOR="true";
  const {reconcileOne}=await import("../src/modules/access/access.service");
  await prisma.router.update({where:{id:routerId},data:{host:"simulated-router.local"}});
  const accounts=await prisma.accessAccount.findMany({where:{routerId}});
  for (const a of accounts) {
    await prisma.accessAccount.update({where:{id:a.id},data:{expiresAt:new Date(Date.now()+60_000),nextSyncAt:new Date()}});
    await reconcileOne(a.id);
    assert.equal((await prisma.accessAccount.findUniqueOrThrow({where:{id:a.id}})).enabledOnRouter,true);
    await prisma.accessAccount.update({where:{id:a.id},data:{expiresAt:new Date(Date.now()-1),nextSyncAt:new Date()}});
    await reconcileOne(a.id);
    assert.equal((await prisma.accessAccount.findUniqueOrThrow({where:{id:a.id}})).enabledOnRouter,false);
  }
  delete process.env.ROUTER_SIMULATOR;
});
test("signed webhook only schedules verification and rejects altered body",async()=>{
  const {createHmac}=await import("crypto");
  process.env.PAYSTACK_MODE="test";process.env.PAYSTACK_SECRET_KEY="sk_test_fake";
  process.env.PAYSTACK_TENANT_ID=tenantId;process.env.PAYSTACK_RETURN_ORIGIN="http://localhost:8080";
  delete process.env.PAYSTACK_WEBHOOK_SECRET;
  const reference="sn-"+(await import("crypto")).randomUUID();
  const p=await prisma.payment.create({data:{tenantId,customerId,accessAccountId:accountId,accessMinutes:60,method:"PAYSTACK",
    amount:50,paystackMode:"test",paystackReference:reference}});
  const raw=JSON.stringify({event:"charge.success",data:{reference,status:"success",amount:5000}});
  const signature=createHmac("sha512",process.env.PAYSTACK_SECRET_KEY).update(raw).digest("hex");
  const send=(body:string)=>fetch(base+"/payments/paystack/webhook",{method:"POST",headers:{"Content-Type":"application/json","X-Paystack-Signature":signature},body});
  assert.equal((await send(raw+" ")).status,401);
  assert.equal((await send(raw)).status,200);
  const stored=await prisma.payment.findUniqueOrThrow({where:{id:p.id}});
  assert.equal(stored.status,"PENDING");
  assert.ok(stored.nextVerificationAt);
  assert.equal(await prisma.subscription.count({where:{paymentId:p.id}}),0);
});
