import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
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
    { name: "1 Hour Hotspot", type: "HOURLY" as const, price: 10, validityMinutes: 60, downloadSpeedKbps: 4096, uploadSpeedKbps: 2048, deviceLimit: 1 },
    { name: "Daily Unlimited", type: "DAILY" as const, price: 50, validityMinutes: 1440, isUnlimited: true, downloadSpeedKbps: 8192, uploadSpeedKbps: 4096, deviceLimit: 2 },
    { name: "Weekly Bundle", type: "WEEKLY" as const, price: 250, validityMinutes: 10080, dataCapMb: 20000, downloadSpeedKbps: 10240, uploadSpeedKbps: 5120, deviceLimit: 2 },
    { name: "Monthly Unlimited", type: "MONTHLY" as const, price: 1500, validityMinutes: 43200, isUnlimited: true, downloadSpeedKbps: 20480, uploadSpeedKbps: 10240, deviceLimit: 3 },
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
