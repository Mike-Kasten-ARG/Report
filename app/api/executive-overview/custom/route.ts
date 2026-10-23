import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { demoJson } from "../../../lib/demo/session";
import {
  customBriefAsOf,
  customBriefColumnsReady,
  customBriefDbSetupError,
  customBriefEmptyReason,
  isMissingColumn,
  resolveCustomBriefPrompts,
  runCustomBriefSections,
} from "../../../lib/briefing/customBrief";
import { getBriefingSettings, isBriefingSetupError } from "../../../lib/briefing/settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

function queryVal(request: Request, name: string) {
  try {
    return new URL(request.url).searchParams.get(name);
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiSessionTab("executive-overview");
    if (!scoped.ok) return scoped.response;
    const tenantId = scoped.tenant.tenantId;
    const companyTag = scoped.tenant.tenantCompanyTag;
    const asOf = customBriefAsOf();
    let ready = false;
    try {
      ready = await customBriefColumnsReady();
    } catch (e: unknown) {
      if (isBriefingSetupError(e) || isMissingColumn(e)) {
        return demoJson({
          enabled: false,
          ready: false,
          asOf: asOf,
          timezone: "America/New_York",
          sections: [],
          emptyReason: "disabled",
          dbError: customBriefDbSetupError(e),
        });
      }
      throw e;
    }
    if (!ready) {
      return demoJson({
        enabled: false,
        ready: false,
        asOf: asOf,
        timezone: "America/New_York",
        sections: [],
        emptyReason: "disabled",
        dbError: customBriefDbSetupError(),
      });
    }

    let settings;
    try {
      settings = await getBriefingSettings(tenantId);
    } catch (e: unknown) {
      if (isBriefingSetupError(e)) {
        return demoJson({
          enabled: false,
          ready: true,
          asOf: asOf,
          timezone: "America/New_York",
          sections: [],
          emptyReason: "disabled",
          dbError: e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Could not load briefing settings",
        });
      }
      throw e;
    }

    const emptyReason = customBriefEmptyReason(settings.customBriefEnabled, settings.customBriefPromptIds);
    if (emptyReason) {
      return demoJson({
        enabled: settings.customBriefEnabled,
        ready: true,
        asOf: asOf,
        timezone: "America/New_York",
        sections: [],
        promptCount: settings.customBriefPromptIds.length,
        emptyReason: emptyReason,
      });
    }

    const prompts = await resolveCustomBriefPrompts(
      tenantId,
      settings.customBriefUserId,
      settings.customBriefPromptIds
    );
    const sections = await runCustomBriefSections({
      request: request,
      companyTag: companyTag,
      tenantId: tenantId,
      prompts: prompts,
      year: queryVal(request, "year"),
      month: queryVal(request, "month"),
      salesman: queryVal(request, "salesman"),
      branch: queryVal(request, "branch"),
      productLine: queryVal(request, "productLine"),
      priceGroup: queryVal(request, "priceGroup"),
      allowedTabs: scoped.tenant.allowedTabs,
      isMaster: scoped.tenant.isMaster,
      salesmanScope: scoped.tenant.salesmanScope,
      sessionTenant: scoped.tenant,
      ownerUserId: settings.customBriefUserId,
    });
    return demoJson({
      enabled: true,
      ready: true,
      asOf: asOf,
      timezone: "America/New_York",
      sections: sections,
      promptCount: prompts.length,
      emptyReason: null,
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load Custom Brief";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({
      enabled: false,
      ready: false,
      asOf: customBriefAsOf(),
      timezone: "America/New_York",
      sections: [],
      emptyReason: "disabled",
      error: msg,
    });
  }
}
