import { listActiveTenants } from "../auth/users";
import { loggedGenericError } from "../http/publicErrorMessage";
import { currentMonthKey, shouldAutoCapture } from "./clock";
import { captureSectionSnapshot } from "./capture";
import { insertMomSnapshot } from "./store";
import { MOM_SECTIONS, type MomCaptureKind, type MomSection } from "./types";

export type MomRunResult = {
  tenantId: string;
  companyTag: string;
  section: MomSection;
  monthKey: string;
  status: "inserted" | "exists" | "error";
  error?: string;
};

export async function captureTenantSection(opts: {
  request: Request;
  tenantId: string;
  companyTag: string;
  tenantName?: string;
  section: MomSection;
  monthKey: string;
  captureKind: MomCaptureKind;
  mode: "cron" | "session";
}): Promise<MomRunResult> {
  const base = {
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    section: opts.section,
    monthKey: opts.monthKey,
  };
  try {
    const frozen = await captureSectionSnapshot(opts);
    const saved = await insertMomSnapshot({
      tenantId: opts.tenantId,
      section: opts.section,
      monthKey: opts.monthKey,
      captureKind: opts.captureKind,
      asOf: frozen.asOf,
      kpis: frozen.kpis,
      previewSvg: frozen.previewSvg,
    });
    return { ...base, status: saved.inserted ? "inserted" : "exists" };
  } catch (e: any) {
    return {
      ...base,
      status: "error",
      error: loggedGenericError(e, "Capture failed", "cron/mom-snapshots"),
    };
  }
}

export async function runScheduledMomSnapshots(opts: { request: Request; force?: boolean; now?: Date }) {
  const now = opts.now || new Date();
  const monthKey = currentMonthKey(now);
  const autoOpen = shouldAutoCapture(now);
  if (!autoOpen && !opts.force) {
    return {
      ran: false,
      skipped: "not_day_one",
      monthKey: monthKey,
      timezone: "America/New_York",
      results: [] as MomRunResult[],
    };
  }
  const kind: MomCaptureKind = autoOpen && !opts.force ? "auto" : "backfill";
  const tenants = await listActiveTenants();
  const results: MomRunResult[] = [];
  for (let t = 0; t < tenants.length; t++) {
    const tenant = tenants[t];
    for (let s = 0; s < MOM_SECTIONS.length; s++) {
      const result = await captureTenantSection({
        request: opts.request,
        tenantId: tenant.id,
        companyTag: tenant.company_tag,
        tenantName: tenant.name,
        section: MOM_SECTIONS[s],
        monthKey: monthKey,
        captureKind: kind,
        mode: "cron",
      });
      results.push(result);
    }
  }
  return {
    ran: true,
    skipped: null as string | null,
    monthKey: monthKey,
    captureKind: kind,
    tenantCount: tenants.length,
    results: results,
  };
}
