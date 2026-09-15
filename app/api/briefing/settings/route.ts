import { NextResponse } from "next/server";
import { listScorecardBriefMeta } from "../../../lib/briefing/scorecards";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import {
  briefingDbSetupError,
  defaultBriefingSettings,
  getBriefingSettings,
  saveBriefingSettings,
} from "../../../lib/briefing/settings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// TODO(auth): another dev owns permissions for briefing settings.

function isSetupError(e: any) {
  const msg = String((e && e.message) || "");
  return msg.indexOf("TODO(backend)") === 0 || msg.toLowerCase().indexOf("permission denied") >= 0;
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const settings = await getBriefingSettings();
    return NextResponse.json({ settings: settings, persisted: true });
  } catch (e: any) {
    if (isSetupError(e)) {
      return NextResponse.json({
        settings: defaultBriefingSettings(),
        persisted: false,
        dbError: briefingDbSetupError(e),
      });
    }
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load settings" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const body = await request.json().catch(function () {
      return {};
    });
    const existing = await getBriefingSettings();
    const settings = await saveBriefingSettings({
      recipients: Array.isArray(body.recipients) ? body.recipients : existing.recipients,
      daysOfWeek: Array.isArray(body.daysOfWeek) ? body.daysOfWeek : existing.daysOfWeek,
      sendTime: body.sendTime != null ? String(body.sendTime) : existing.sendTime,
      timezone: body.timezone != null ? String(body.timezone) : existing.timezone,
      enabled: typeof body.enabled === "boolean" ? body.enabled : existing.enabled,
      selectedScorecardIds: Array.isArray(body.selectedScorecardIds)
        ? body.selectedScorecardIds
        : existing.selectedScorecardIds,
    });
    return NextResponse.json({ settings: settings, scorecards: listScorecardBriefMeta() });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to save settings" }, { status: 500 });
  }
}
