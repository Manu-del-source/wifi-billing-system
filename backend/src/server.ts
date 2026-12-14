import http from "http";
import { createApp } from "./app";
import { env } from "./config/env";
import { initSockets } from "./sockets";
import { logger } from "./utils/logger";
import { prisma } from "./config/prisma";

import { reconcileDueAccounts } from "./modules/access/access.service";
import { verifyDuePaystackPayments } from "./modules/payments/paystack.service";
import { verifyDuePayments } from "./modules/payments/settlement.service";

async function main() {
  const app = createApp();
  const httpServer = http.createServer(app);

  initSockets(httpServer);

  httpServer.listen(env.port, () => {
    logger.info(`API server listening on port ${env.port} (${env.nodeEnv})`);
    logger.info(`Swagger docs available at http://localhost:${env.port}/api-docs`);
  });

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await Promise.all([reconcileDueAccounts(), verifyDuePayments(), verifyDuePaystackPayments()]);
    } catch {
      logger.error("Billing worker failed; will retry");
    } finally { running = false; }
  };
  const timer = setInterval(() => void tick(), 10_000);
  void tick();

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    clearInterval(timer);
    httpServer.close(() => logger.info("HTTP server closed"));
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  logger.error("Fatal startup error", { error: err instanceof Error ? err.message : err });
  process.exit(1);
});
