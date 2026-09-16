import { NextResponse } from "next/server";
import { listScorecardBriefMeta } from "../../../lib/briefing/scorecards";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import {
  briefingDbSetupError,
  defaultBriefingSettings,
  loadBriefingSettings,
  saveBriefingSettings,
} from "../../../lib/briefing/settings";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";
import { tenantUiLabel } from "../../../lib/auth/tenantFilter";
import type { BriefingSettings } from "../../../lib/briefing/types";

function briefingAuditPayload(settings: BriefingSettings) {
  return {
    recipients: settings.recipients,
    daysOfWeek: settings.daysOfWeek,
    sendTime: settings.sendTime,
    timezone: settings.timezone,
    enabled: settings.enabled,
    selectedScorecardIds: settings.selectedScorecardIds,
  };
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isSetupError(e: any) {
  const msg = String((e && e.message) || "");
  return msg.indexOf("TODO(backend)") === 0 || msg.toLowerCase().indexOf("permission denied") >= 0;
}

export async function GET() {
  try {
    const scoped = await requireApiSessionTab("briefing");
    if (!scoped.ok) return scoped.response;
    const tenantId = scoped.tenant.tenantId;
    const settings = await loadBriefingSettings(tenantId);
    return NextResponse.json({
      settings: settings || defaultBriefingSettings(),
      persisted: !!settings,
    });
  } catch (e: any) {
    if (isSetupError(e)) {
      return NextResponse.json({
        settings: defaultBriefingSettings(),
        persisted: false,
        dbError: briefingDbSetupError(e),
      });
    }
    const msg = e && e.message ? String(e.message) : "Failed to load settings";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const scoped = await requireApiSessionTab("briefing");
    if (!scoped.ok) return scoped.response;
    const tenantId = scoped.tenant.tenantId;
    const body = await request.json().catch(function () {
      return {};
    });
    const existing = (await loadBriefingSettings(tenantId)) || defaultBriefingSettings();
    const settings = await saveBriefingSettings(tenantId, {
      recipients: Array.isArray(body.recipients) ? body.recipients : existing.recipients,
      daysOfWeek: Array.isArray(body.daysOfWeek) ? body.daysOfWeek : existing.daysOfWeek,
      sendTime: body.sendTime != null ? String(body.sendTime) : existing.sendTime,
      timezone: body.timezone != null ? String(body.timezone) : existing.timezone,
      enabled: typeof body.enabled === "boolean" ? body.enabled : existing.enabled,
      selectedScorecardIds: Array.isArray(body.selectedScorecardIds)
        ? body.selectedScorecardIds
        : existing.selectedScorecardIds,
    });
    await writeAuditEvent({
      request: request,
      tenantId: tenantId,
      actorUserId: scoped.tenant.userId,
      actorUsername: scoped.tenant.username,
      action: AUDIT_ACTIONS.BRIEFING_SETTINGS_SAVE,
      entityType: "briefing_settings",
      entityId: tenantId,
      summary:
        "Saved Morning Brief settings for " +
        tenantUiLabel({
          name: scoped.tenant.tenantName,
          companyTag: scoped.tenant.tenantCompanyTag,
        }),
      before: briefingAuditPayload(existing),
      after: briefingAuditPayload(settings),
    });
    return NextResponse.json({ settings: settings, scorecards: listScorecardBriefMeta() });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to save settings";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
