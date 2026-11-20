import { GET as getArOpen } from "../../api/ar/open/route";
import { GET as getArPaid } from "../../api/ar/paid/route";
import { GET as getApOpen } from "../../api/ap/open/route";
import { GET as getApPaid } from "../../api/ap/paid/route";
import {
  COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR,
  headersWithoutInternalBriefSecret,
  internalBriefRequest,
} from "../auth/sessionTenant";
import { buildLacking, buildOverview, buildValue, loadInventoryBundle } from "../inventoryLib";
import { tenantUiLabel } from "../auth/tenantFilter";
import { freezeSectionKpis } from "./freeze";
import { buildMomPreviewSvg } from "./preview";
import type { MomCaptureKind, MomFrozenKpis, MomSection } from "./types";

function emptyInventoryQuery() {
  return {
    products: [] as string[],
    ranks: [] as string[],
    warehouses: [] as string[],
    lines: [] as string[],
    priceGroups: [] as string[],
    vendors: [] as string[],
    demand: null as string | null,
    valueAnalysis: null as string | null,
  };
}

async function callGet(handler: (req: Request) => Promise<Response>, request: Request): Promise<any> {
  const res = await handler(request);
  const data = await res.json();
  if (!res.ok || (data && data.error)) {
    throw new Error(String((data && data.error) || "KPI load failed"));
  }
  return data;
}

function sessionRequest(request: Request, path: string) {
  return new Request("http://mom.local" + path, {
    headers: headersWithoutInternalBriefSecret(request.headers),
    method: "GET",
  });
}

export async function loadSectionKpis(opts: {
  request: Request;
  companyTag: string;
  section: MomSection;
  mode: "cron" | "session";
}): Promise<MomFrozenKpis> {
  const tag = String(opts.companyTag || "").trim();
  if (!tag) throw new Error("Select a tenant");
  const reqFor = (path: string) =>
    opts.mode === "cron"
      ? internalBriefRequest(opts.request, path, tag, COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR)
      : sessionRequest(opts.request, path);

  if (opts.section === "inventory") {
    const bundle = await loadInventoryBundle(tag);
    const q = emptyInventoryQuery();
    return freezeSectionKpis("inventory", {
      overview: buildOverview(bundle, q),
      value: buildValue(bundle, q),
      lacking: buildLacking(bundle, q),
    });
  }

  if (opts.section === "ar") {
    const [open, paid] = await Promise.all([
      callGet(getArOpen, reqFor("/api/ar/open")),
      callGet(getArPaid, reqFor("/api/ar/paid")),
    ]);
    return freezeSectionKpis("ar", { open: open, paid: paid });
  }

  const [open, paid] = await Promise.all([
    callGet(getApOpen, reqFor("/api/ap/open")),
    callGet(getApPaid, reqFor("/api/ap/paid")),
  ]);
  return freezeSectionKpis("ap", { open: open, paid: paid });
}

export async function captureSectionSnapshot(opts: {
  request: Request;
  tenantId: string;
  companyTag: string;
  tenantName?: string;
  section: MomSection;
  monthKey: string;
  captureKind: MomCaptureKind;
  mode: "cron" | "session";
}) {
  const kpis = await loadSectionKpis({
    request: opts.request,
    companyTag: opts.companyTag,
    section: opts.section,
    mode: opts.mode,
  });
  const previewSvg = buildMomPreviewSvg({
    section: opts.section,
    monthKey: opts.monthKey,
    tenantName: tenantUiLabel({ name: opts.tenantName, companyTag: opts.companyTag }),
    kpis: kpis,
    captureKind: opts.captureKind,
  });
  return {
    kpis: kpis,
    previewSvg: previewSvg,
    asOf: kpis.asOf,
  };
}
