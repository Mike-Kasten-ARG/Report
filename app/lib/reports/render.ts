import {
  FAIL_CLOSED_INTERNAL_BRIEF_ACTOR,
  internalBriefRequest,
  requireApiTenant,
  type InternalBriefActor,
} from "../auth/sessionTenant";
import type { SalesmanScope } from "../auth/salesmanFilter";
import { buildReportPdf } from "./composePdf";
import { buildReportCsv } from "./exportCsv";
import { layoutReport } from "./layout";
import { askContextFromRequest, resolveReportDoc } from "./resolve";
import type { ReportDoc, ReportFilters, ResolvedMap } from "./types";
import type { LaidOutPage } from "./layout";

export function emptyReportFilters(): ReportFilters {
  return { year: "all", month: "all", salesman: "all", branch: "all", productLine: "all", priceGroup: "all" };
}

export type LiveReportRender = {
  resolved: ResolvedMap;
  pages: LaidOutPage[];
  pdf: Buffer;
  csv: string;
};

export async function renderLiveReport(opts: {
  doc: ReportDoc;
  request: Request;
  companyTag: string;
  filters?: ReportFilters;
  internal?: boolean;
  salesmanActor?: InternalBriefActor | null;
  salesmanScope?: SalesmanScope | null;
}): Promise<LiveReportRender> {
  const filters = opts.filters || emptyReportFilters();
  let request = opts.request;
  let salesmanScope = opts.salesmanScope || undefined;
  if (opts.internal) {
    request = internalBriefRequest(
      opts.request,
      "/api/reports/internal",
      opts.companyTag,
      opts.salesmanActor || FAIL_CLOSED_INTERNAL_BRIEF_ACTOR
    );
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) {
      throw new Error("Forbidden");
    }
    salesmanScope = scoped.salesmanScope;
  }
  const askCtx = askContextFromRequest(request, opts.companyTag, filters, salesmanScope);
  const resolved = await resolveReportDoc(opts.doc, askCtx);
  const pages = layoutReport(opts.doc, resolved, filters);
  return {
    resolved: resolved,
    pages: pages,
    pdf: buildReportPdf(pages),
    csv: buildReportCsv(opts.doc, resolved, filters),
  };
}
