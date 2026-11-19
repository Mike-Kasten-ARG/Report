import { NextResponse } from "next/server";
import { listScorecardBriefMeta } from "../../../lib/briefing/scorecards";
import { requireApiSessionTab, restrictedSalesmanResponse } from "../../../lib/auth/sessionTenant";
import {
  briefingDbSetupError,
  defaultBriefingSettings,
  isBriefingSetupError,
  loadBriefingSettings,
  saveBriefingSettings,
} from "../../../lib/briefing/settings";
import {
  customBriefColumnsReady,
  customBriefDbSetupError,
  isMissingColumn,
  listCustomBriefPickerPrompts,
  resolveCustomBriefPrompts,
} from "../../../lib/briefing/customBrief";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";
import { tenantUiLabel } from "../../../lib/auth/tenantFilter";
import type { BriefingSettings } from "../../../lib/briefing/types";
import { internalErrorResponse } from "../../../lib/http/internalError";

function briefingAuditPayload(settings: BriefingSettings) {
  return {
    recipients: settings.recipients,
    daysOfWeek: settings.daysOfWeek,
    sendTime: settings.sendTime,
    timezone: settings.timezone,
    enabled: settings.enabled,
    selectedScorecardIds: settings.selectedScorecardIds,
    customBriefEnabled: settings.customBriefEnabled,
    customBriefPromptIds: settings.customBriefPromptIds,
    customBriefUserId: settings.customBriefUserId,
  };
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const scoped = await requireApiSessionTab("briefing");
    if (!scoped.ok) return scoped.response;
    const tenantId = scoped.tenant.tenantId;
    const loaded = await loadBriefingSettings(tenantId);
    const settings = loaded || defaultBriefingSettings();
    let customBriefReady = false;
    let customBriefDbError: string | null = null;
    try {
      customBriefReady = await customBriefColumnsReady();
    } catch (e: unknown) {
      customBriefReady = false;
      customBriefDbError = isMissingColumn(e) || isBriefingSetupError(e) ? customBriefDbSetupError(e) : null;
    }
    if (!customBriefReady && !customBriefDbError) customBriefDbError = customBriefDbSetupError();
    const picker = await listCustomBriefPickerPrompts(tenantId, scoped.tenant.userId);
    const selectedPrompts = customBriefReady
      ? await resolveCustomBriefPrompts(tenantId, settings.customBriefUserId, settings.customBriefPromptIds)
      : [];
    return NextResponse.json({
      settings: settings,
      persisted: !!loaded,
      customBriefReady: customBriefReady,
      customBriefDbError: customBriefReady ? null : customBriefDbError,
      savedPrompts: picker,
      customBriefPrompts: selectedPrompts,
    });
  } catch (e: any) {
    if (isBriefingSetupError(e)) {
      return NextResponse.json({
        settings: defaultBriefingSettings(),
        persisted: false,
        dbError: briefingDbSetupError(e),
        customBriefReady: false,
        savedPrompts: [],
        customBriefPrompts: [],
      });
    }
    const msg = e && e.message ? String(e.message) : "Failed to load settings";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "briefing/settings");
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
    if (Array.isArray(body.recipients)) {
      const denied = restrictedSalesmanResponse(scoped.tenant);
      if (denied) return denied;
    }
    const existing = (await loadBriefingSettings(tenantId)) || defaultBriefingSettings();
    const customTouched =
      typeof body.customBriefEnabled === "boolean" || Array.isArray(body.customBriefPromptIds);
    const settings = await saveBriefingSettings(tenantId, {
      recipients: Array.isArray(body.recipients) ? body.recipients : existing.recipients,
      daysOfWeek: Array.isArray(body.daysOfWeek) ? body.daysOfWeek : existing.daysOfWeek,
      sendTime: body.sendTime != null ? String(body.sendTime) : existing.sendTime,
      timezone: body.timezone != null ? String(body.timezone) : existing.timezone,
      enabled: typeof body.enabled === "boolean" ? body.enabled : existing.enabled,
      selectedScorecardIds: Array.isArray(body.selectedScorecardIds)
        ? body.selectedScorecardIds
        : existing.selectedScorecardIds,
      customBriefEnabled:
        typeof body.customBriefEnabled === "boolean" ? body.customBriefEnabled : existing.customBriefEnabled,
      customBriefPromptIds: Array.isArray(body.customBriefPromptIds)
        ? body.customBriefPromptIds
        : existing.customBriefPromptIds,
      customBriefUserId: customTouched ? scoped.tenant.userId : existing.customBriefUserId,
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
    if (isBriefingSetupError(e)) {
      return NextResponse.json({ error: briefingDbSetupError(e) }, { status: 503 });
    }
    return internalErrorResponse(e, "briefing/settings");
  }
}
