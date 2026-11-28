import { NextResponse } from "next/server";
import { demoJson } from "../../lib/demo/session";
import { serviceHttpResponse } from "../../lib/service/db";
import { requireServiceTenant } from "../../lib/service/dAuth";
import { getSql } from "../../lib/service/dSql";
import { serviceJsonPayload } from "../../lib/service/costMarginAccess";
import type { ServiceRole } from "../../lib/service/types";
import { writeAuditEvent, auditActorFromTenant } from "../../lib/audit";

export { demoJson, requireServiceTenant, serviceHttpResponse };

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(function () {
    return {};
  });
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  return body as Record<string, unknown>;
}

export async function withServiceWrite<T>(
  request: Request,
  logLabel: string,
  fn: (ctx: {
    tenantId: string;
    username: string;
    userId: string;
    ip: string | null;
    serviceRole: ServiceRole;
    isMaster: boolean;
  }) => Promise<T>
): Promise<NextResponse> {
  try {
    const scoped = await requireServiceTenant(request);
    if (!scoped.ok) return scoped.response;
    const forwarded = request.headers.get("x-forwarded-for") || "";
    const first = forwarded.split(",")[0] ? forwarded.split(",")[0].trim() : "";
    const ip = first || request.headers.get("x-real-ip") || null;
    const data = await fn({
      tenantId: scoped.tenantId,
      username: scoped.username,
      userId: scoped.userId,
      ip: ip,
      serviceRole: scoped.serviceRole,
      isMaster: scoped.isMaster,
    });
    return demoJson(await serviceJsonPayload(scoped, data, getSql()));
  } catch (e: unknown) {
    return serviceHttpResponse(e, logLabel);
  }
}

export async function auditService(
  request: Request,
  tenantId: string,
  username: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  after?: unknown,
  userId?: string
): Promise<void> {
  try {
    const actor = auditActorFromTenant({ tenantId: tenantId, username: username, userId: userId || "" });
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId || tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername || username,
      action: action,
      entityType: entityType,
      entityId: entityId,
      summary: summary,
      after: after,
    });
  } catch {
    /* Audit is best-effort; missing schema must not fail the sale. */
  }
}
