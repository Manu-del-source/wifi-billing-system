import { Request } from "express";
import { prisma } from "../config/prisma";

interface AuditParams {
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Records an entry in the immutable audit trail. Call this from controllers
 * after a state-changing action succeeds (create/update/delete/approve/etc).
 */
export async function recordAudit(req: Request, params: AuditParams) {
  await prisma.auditLog.create({
    data: {
      tenantId: req.auth?.tenantId ?? null,
      userId: req.auth?.userId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      ipAddress: req.ip,
      metadata: params.metadata as never,
    },
  });
}
