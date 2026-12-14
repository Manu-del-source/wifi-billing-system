import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === "production") {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password || password.length < 16) throw new Error("Set ADMIN_EMAIL and a unique ADMIN_PASSWORD of at least 16 characters");
    const name = process.env.ISP_NAME;
    const slug = process.env.ISP_SLUG;
    const phone = process.env.ISP_CONTACT_PHONE;
    if (!name || !slug || !/^[a-z0-9-]+$/.test(slug) || !phone) throw new Error("Set ISP_NAME, ISP_SLUG and ISP_CONTACT_PHONE");
    const tenant = await prisma.tenant.upsert({where:{slug}, update:{}, create:{name,slug,status:"ACTIVE",contactEmail:email,contactPhone:phone}});
    const user = await prisma.user.upsert({where:{email},update:{},create:{email,tenantId:tenant.id,fullName:"ISP administrator",role:"ADMIN",passwordHash:await bcrypt.hash(password,12)}});
    if (user.tenantId !== tenant.id || user.role !== "ADMIN") throw new Error("Existing administrator belongs to a different tenant");
    console.log("ISP administrator initialized. Tenant ID:", tenant.id);
    return;
  }
  console.log("Seeding database...");

  const superAdminPassword = await bcrypt.hash("ChangeMe123!", 12);
  await prisma.user.upsert({
    where: { email: "superadmin@wifibilling.co.ke" },
    update: {},
    create: {
      fullName: "Platform Super Admin",
      email: "superadmin@wifibilling.co.ke",
      passwordHash: superAdminPassword,
      role: "SUPER_ADMIN",
    },
  });

  const tenant = await prisma.tenant.upsert({
    where: { slug: "demo-isp" },
    update: {},
    create: {
      name: "Demo Broadband Ltd",
      slug: "demo-isp",
      status: "ACTIVE",
      contactEmail: "ops@demo-isp.co.ke",
      contactPhone: "254700000000",
      address: "Eldoret, Kenya",
    },
  });

  await prisma.tenantSetting.upsert({
    where: { tenantId: tenant.id },
    update: {},
    create: { tenantId: tenant.id, currency: "KES", timezone: "Africa/Nairobi" },
  });

  const adminPassword = await bcrypt.hash("ChangeMe123!", 12);
  await prisma.user.upsert({
    where: { email: "admin@demo-isp.co.ke" },
    update: {},
    create: {
      tenantId: tenant.id,
      fullName: "Demo ISP Admin",
      email: "admin@demo-isp.co.ke",
      passwordHash: adminPassword,
      role: "ADMIN",
    },
  });

  const packages = [
    { name: "1 Hour Hotspot", type: "HOURLY" as const, price: 10, validityMinutes: 60, isUnlimited: true, downloadSpeedKbps: 4096, uploadSpeedKbps: 2048, deviceLimit: 1 },
    { name: "Daily Unlimited", type: "DAILY" as const, price: 50, validityMinutes: 1440, isUnlimited: true, downloadSpeedKbps: 8192, uploadSpeedKbps: 4096, deviceLimit: 2 },
    { name: "Weekly Bundle", type: "WEEKLY" as const, price: 250, validityMinutes: 10080, dataCapMb: 20000, downloadSpeedKbps: 10240, uploadSpeedKbps: 5120, deviceLimit: 2 },
    { name: "Monthly Unlimited", type: "MONTHLY" as const, price: 1500, validityMinutes: 43200, isUnlimited: true, downloadSpeedKbps: 20480, uploadSpeedKbps: 10240, deviceLimit: 1, authMode: "PPPOE" as const },
    { name: "Night Bundle (12am-6am)", type: "NIGHT_BUNDLE" as const, price: 20, validityMinutes: 360, isUnlimited: true, downloadSpeedKbps: 10240, uploadSpeedKbps: 5120, deviceLimit: 1 },
  ];

  for (const [i, p] of packages.entries()) {
    await prisma.package.upsert({
      where: { id: `seed-${tenant.id}-${i}` },
      update: {},
      create: { id: `seed-${tenant.id}-${i}`, tenantId: tenant.id, sortOrder: i, ...p },
    });
  }

  console.log("Seed complete. Super admin: superadmin@wifibilling.co.ke / ChangeMe123!");
  console.log("Demo ISP admin: admin@demo-isp.co.ke / ChangeMe123!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
