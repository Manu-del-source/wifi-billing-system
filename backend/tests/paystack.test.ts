import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "crypto";
import {Prisma} from "@prisma/client";
import {minorAmount,checkoutUrl,verifySignature} from "../src/modules/payments/paystack.service";

test("KES amount uses integer minor units; checkout URL is limited to Paystack",()=>{
  assert.equal(minorAmount(new Prisma.Decimal("125.35")),12535);
  assert.throws(()=>minorAmount(new Prisma.Decimal("0")));
  assert.throws(()=>minorAmount(new Prisma.Decimal("1.001")));
  assert.equal(checkoutUrl("https://checkout.paystack.com/test-code"),"https://checkout.paystack.com/test-code");
  for(const url of ["https://checkout.paystack.com.evil.test/","http://checkout.paystack.com/","https://checkout.paystack.com@evil.test/"])
    assert.equal(checkoutUrl(url),undefined);
});
test("legacy and timestamped Paystack signatures authenticate exact bytes, reject replay and downgrade",()=>{
  process.env.PAYSTACK_MODE="test";
  process.env.PAYSTACK_SECRET_KEY="sk_test_not_real";
  process.env.PAYSTACK_TENANT_ID="test-tenant";
  process.env.PAYSTACK_RETURN_ORIGIN="http://localhost:8080";
  const raw=Buffer.from('{"event":"charge.success"}'), now=1770000000000, t=String(now/1000);
  const legacy=createHmac("sha512",process.env.PAYSTACK_SECRET_KEY).update(raw).digest("hex");
  delete process.env.PAYSTACK_WEBHOOK_SECRET;
  assert.equal(verifySignature(raw,undefined,legacy,now),true);
  assert.equal(verifySignature(Buffer.concat([raw,Buffer.from(" ")]),undefined,legacy,now),false);
  process.env.PAYSTACK_WEBHOOK_SECRET="whsec_test_only";
  const modern=`t=${t},v1=whk_old:${"0".repeat(128)},v1=whk_new:${createHmac("sha512",process.env.PAYSTACK_WEBHOOK_SECRET).update(t+".").update(raw).digest("hex")}`;
  assert.equal(verifySignature(raw,modern,legacy,now),true);
  assert.equal(verifySignature(raw,modern,legacy,now+301000),false);
  assert.equal(verifySignature(raw,undefined,legacy,now),false);
  assert.equal(verifySignature(raw,"invalid",legacy,now),false);
  assert.equal(verifySignature(Buffer.from("{}"),modern,legacy,now),false);
});
