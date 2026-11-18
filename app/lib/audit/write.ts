import { todoSetupMessage } from "../auth/setupHttpCopy";
import { getSql } from "../db";

const JSON_MAX = 16000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SECRET_KEY: Record<string, boolean> = {
  password: true,
  password_hash: true,
  passwordhash: true,
  hashed_password: true,
  secret: true,
  token: true,
  authorization: true,
  cron_secret: true,
  crons_secret: true,
  auth_secret: true,
};

export type WriteAuditEventInput = {
  tenantId?: string | null;
  actorUserId?: string | null;
  actorUsername?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  before?: unknown;
  after?: unknown;
  request?: Request;
  ip?: string | null;
  userAgent?: string | null;
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function uuidOrNull(value: unknown): string | null {
  const id = str(value);
  if (!id) return null;
  if (!UUID_RE.test(id)) return null;
  return id;
}

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export const AUDIT_SETUP_TODO =
  "TODO(backend): create public.audit_events as the database owner (see app/lib/audit/schema.sql), then GRANT SELECT/INSERT to the app role.";

export const AUDIT_SETUP_PUBLIC =
  "Audit trail isn't available yet. An administrator needs to finish setup.";

export function auditDbSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  return todoSetupMessage(msg, AUDIT_SETUP_TODO);
}

function redact(value: unknown): unknown {
  if (value == null) return value;
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (let i = 0; i < value.length; i++) out.push(redact(value[i]));
    return out;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (SECRET_KEY[key.toLowerCase()]) {
        out[key] = "[redacted]";
      } else {
        out[key] = redact(obj[key]);
      }
    }
    return out;
  }
  return value;
}

function toJsonText(value: unknown): string | null {
  if (value == null) return null;
  try {
    let text = JSON.stringify(redact(value));
    if (!text || text === "undefined") return null;
    if (text.length > JSON_MAX) {
      text = JSON.stringify({ truncated: true, preview: text.slice(0, JSON_MAX - 80) });
    }
    return text;
  } catch {
    return null;
  }
}

function requestMeta(request?: Request) {
  if (!request) return { ip: null as string | null, userAgent: null as string | null };
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0] ? forwarded.split(",")[0].trim() : "";
  const ip = first || request.headers.get("x-real-ip") || request.headers.get("cf-connecting-ip") || null;
  const userAgent = request.headers.get("user-agent") || null;
  return { ip: ip, userAgent: userAgent };
}

export async function ensureAuditSchema() {
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.audit_events LIMIT 0`;
    return;
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(auditDbSetupError(probeErr));
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.audit_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NULL,
        actor_user_id uuid NULL,
        actor_username text NOT NULL DEFAULT '',
        action text NOT NULL,
        entity_type text NOT NULL DEFAULT '',
        entity_id text NULL,
        summary text NOT NULL DEFAULT '',
        before_json jsonb NULL,
        after_json jsonb NULL,
        ip text NULL,
        user_agent text NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS audit_events_tenant_created_idx
        ON public.audit_events (tenant_id, created_at DESC)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS audit_events_actor_created_idx
        ON public.audit_events (actor_user_id, created_at DESC)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS audit_events_created_idx
        ON public.audit_events (created_at DESC)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(auditDbSetupError(e));
    }
    throw e;
  }
}

async function insertAuditEvent(input: WriteAuditEventInput) {
  const sql = getSql();
  const action = str(input.action);
  if (!action) throw new Error("audit action is required");
  const meta = requestMeta(input.request);
  const tenantId = uuidOrNull(input.tenantId);
  const actorUserId = uuidOrNull(input.actorUserId);
  const actorUsername = str(input.actorUsername);
  const entityType = str(input.entityType);
  const entityId = str(input.entityId) || null;
  const summary = str(input.summary).slice(0, 2000);
  const beforeJson = toJsonText(input.before);
  const afterJson = toJsonText(input.after);
  const ip = str(input.ip) || meta.ip;
  const userAgent = str(input.userAgent) || meta.userAgent;

  await sql`
    INSERT INTO public.audit_events (
      tenant_id,
      actor_user_id,
      actor_username,
      action,
      entity_type,
      entity_id,
      summary,
      before_json,
      after_json,
      ip,
      user_agent
    ) VALUES (
      ${tenantId}::uuid,
      ${actorUserId}::uuid,
      ${actorUsername},
      ${action},
      ${entityType},
      ${entityId},
      ${summary},
      ${beforeJson}::jsonb,
      ${afterJson}::jsonb,
      ${ip},
      ${userAgent}
    )
  `;
}

/**
 * Shared writer for every audit insert. Routes must call this instead of
 * ad-hoc `INSERT INTO audit_events`. Failures are logged and swallowed so a
 * missing table cannot break the user-facing write.
 *
 * See hooks.ts for Coder 2 (GL Budgets) and Coder 3 (tab permissions) wrappers.
 */
export async function writeAuditEvent(input: WriteAuditEventInput): Promise<void> {
  try {
    await insertAuditEvent(input);
  } catch (e: any) {
    const msg = e && e.message ? String(e.message).toLowerCase() : "";
    const missing = msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
    if (missing) {
      try {
        await ensureAuditSchema();
        await insertAuditEvent(input);
        return;
      } catch (retryErr: any) {
        console.error("[audit] write failed after ensure", retryErr && retryErr.message ? retryErr.message : retryErr);
        return;
      }
    }
    console.error("[audit] write failed", e && e.message ? e.message : e);
  }
}

export function auditActorFromTenant(tenant: { userId: string; username: string; tenantId: string } | null | undefined) {
  if (!tenant) {
    return { actorUserId: null as string | null, actorUsername: "", tenantId: null as string | null };
  }
  return { actorUserId: tenant.userId, actorUsername: tenant.username, tenantId: tenant.tenantId };
}

export function auditActorFromMaster(
  gated: { userId: string; username: string },
  tenantId?: string | null
) {
  return {
    actorUserId: gated.userId,
    actorUsername: gated.username,
    tenantId: tenantId || null,
  };
}
