import { NextResponse } from "next/server";
import { AUDIT_ACTIONS } from "../../../lib/audit/actions";
import { auditActorFromTenant, writeAuditEvent } from "../../../lib/audit/write";
import { serviceApi } from "../../../lib/service/routeHandler";
import { loadServiceSettings, saveServiceSettings } from "../../../lib/service/settingsStore";
import { requireOfficeOnly } from "../../../lib/service/techScope";
import type { ServiceSettingsInput } from "../../../lib/service/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return serviceApi(request, "service/settings", async function (auth, sql) {
    await requireOfficeOnly(auth);
    return loadServiceSettings(sql, auth.tenantId, auth.tenantName);
  });
}

export async function PUT(request: Request) {
  return serviceApi(
    request,
    "service/settings",
    async function (auth, sql) {
      await requireOfficeOnly(auth);
      const body = (await request.json().catch(function () {
        return {};
      })) as Record<string, unknown>;
      const patch =
        body && typeof body.settings === "object" && body.settings ? (body.settings as Record<string, unknown>) : body;
      if (
        Object.prototype.hasOwnProperty.call(patch || {}, "viewCostMargin") ||
        Object.prototype.hasOwnProperty.call(body, "viewCostMargin")
      ) {
        return NextResponse.json({ error: "You cannot change this access level." }, { status: 403 });
      }
      const saved = await saveServiceSettings(
        sql,
        auth.tenantId,
        (patch || {}) as Partial<ServiceSettingsInput>,
        auth.tenantName
      );
      const actor = auditActorFromTenant({
        userId: auth.userId,
        username: auth.username,
        tenantId: auth.tenantId,
      });
      await writeAuditEvent({
        request: request,
        tenantId: actor.tenantId,
        actorUserId: actor.actorUserId,
        actorUsername: actor.actorUsername,
        action: AUDIT_ACTIONS.SERVICE_SETTINGS_SAVE,
        entityType: "service_settings",
        entityId: auth.tenantId,
        summary: "Saved AskMike Service settings",
        after: saved.settings,
      });
      return saved;
    },
    { manage: "settings" }
  );
}
