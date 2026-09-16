import { internalBriefRequest } from "../auth/sessionTenant";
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
}): Promise<LiveReportRender> {
  const filters = opts.filters || emptyReportFilters();
  const request = opts.internal
    ? internalBriefRequest(opts.request, "/api/reports/internal", opts.companyTag)
    : opts.request;
  const askCtx = askContextFromRequest(request, opts.companyTag, filters);
  const resolved = await resolveReportDoc(opts.doc, askCtx);
  const pages = layoutReport(opts.doc, resolved, filters);
  return {
    resolved: resolved,
    pages: pages,
    pdf: buildReportPdf(pages),
    csv: buildReportCsv(opts.doc, resolved, filters),
  };
}
