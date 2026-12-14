import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import morgan from "morgan";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env";
import { swaggerSpec } from "./config/swagger";
import { apiLimiter } from "./middleware/rateLimiter";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { logger } from "./utils/logger";

import { accessRouter } from "./modules/access/access.routes";
import { hotspotRouter } from "./modules/access/hotspot.routes";
import { portalRouter } from "./modules/access/portal.routes";
import { authRouter } from "./modules/auth/auth.routes";
import { customersRouter } from "./modules/customers/customers.routes";
import { packagesRouter } from "./modules/packages/packages.routes";
import { vouchersRouter } from "./modules/vouchers/vouchers.routes";
import { paymentsRouter } from "./modules/payments/payments.routes";
import { routersRouter } from "./modules/routers/routers.routes";
import { reportsRouter } from "./modules/reports/reports.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";
import { tenantsRouter } from "./modules/tenants/tenants.routes";

export function createApp() {
  const app = express();

  // Set only when the backend is reachable exclusively through the trusted proxy.
  if (process.env.TRUST_PROXY_HOPS) app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
  // Security headers. CSP is relaxed for the Swagger UI route only.
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: env.corsOrigins, credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(
    morgan("combined", {
      stream: { write: (message) => logger.info(message.trim()) },
    })
  );

  app.get("/health", (_req, res) => res.json({ status: "ok", time: new Date().toISOString() }));

  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  app.use("/api", apiLimiter);
  app.use("/api/auth", authRouter);
  app.use("/api/access", accessRouter);
  app.use("/api/hotspot", hotspotRouter);
  app.use("/api/portal", portalRouter);
  app.use("/api/customers", customersRouter);
  app.use("/api/packages", packagesRouter);
  app.use("/api/vouchers", vouchersRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/routers", routersRouter);
  app.use("/api/reports", reportsRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/tenants", tenantsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
