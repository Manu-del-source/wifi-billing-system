import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { Role } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { ApiError } from "../utils/apiError";

export interface AuthTokenPayload {
  userId: string;
  tenantId: string | null;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthTokenPayload;
    }
  }
}

/** Verifies the Bearer access token and attaches the decoded claims to req.auth. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return next(ApiError.unauthorized("Missing bearer token"));
  }
  const token = header.slice("Bearer ".length);
  try {
    const payload = jwt.verify(token, env.jwt.accessSecret) as AuthTokenPayload;
    const user = await prisma.user.findUnique({where: {id: payload.userId}, include: {tenant: true}});
    if (!user?.isActive || user.role !== payload.role || user.tenantId !== payload.tenantId ||
        (user.role !== "SUPER_ADMIN" && (!user.tenant || !["ACTIVE", "TRIAL"].includes(user.tenant.status))))
      return next(ApiError.unauthorized("Account is disabled or no longer authorized"));
    req.auth = {userId: user.id, tenantId: user.tenantId, role: user.role};
    next();
  } catch {
    next(ApiError.unauthorized("Invalid or expired token"));
  }
}

/** Restricts a route to one or more roles. Call after requireAuth. */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(ApiError.unauthorized());
    if (!roles.includes(req.auth.role)) {
      return next(ApiError.forbidden(`Requires one of roles: ${roles.join(", ")}`));
    }
    next();
  };
}

/**
 * Ensures the resource being accessed belongs to the caller's tenant.
 * SUPER_ADMIN bypasses tenant scoping. Expects req.auth to be set.
 */
export function scopeToTenant(req: Request): string | undefined {
  if (!req.auth) throw ApiError.unauthorized();
  if (req.auth.role === "SUPER_ADMIN") return undefined; // no scoping — sees all tenants
  if (!req.auth.tenantId) throw ApiError.forbidden("Account is not attached to a tenant");
  return req.auth.tenantId;
}
