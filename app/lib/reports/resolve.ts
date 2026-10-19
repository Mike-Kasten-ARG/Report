import { GET as getExecutiveOverview } from "../../api/executive-overview/route";
import {
  FAIL_CLOSED_INTERNAL_BRIEF_ACTOR,
  internalBriefActorFromScope,
  nestedInternalBriefRequest,
  readInternalBriefActor,
} from "../auth/sessionTenant";
import type { AskContext } from "../askTools";
import { runAskTool } from "../askTools";
import { scopedSalesmanFilterValue, type SalesmanScope } from "../auth/salesmanFilter";
import { decodeProductLineParam } from "../demo/productLineAlias";
import { peekProductLineCandidates } from "../demo/resolveIdentityFilter";
import { demoPayload } from "../demo/session";
import { fallbackMorningBrief } from "../executiveExceptions";
import type { ReportDoc, ReportFilters, ResolvedBlock, ResolvedMap } from "./types";

function filterValue(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  return text && text !== "all" ? text : "all";
}

function decodeReportProductLine(value: string, companyTag: string | null): string {
  const raw = String(value || "").trim();
  if (!raw || raw.toLowerCase() === "all") return raw;
  const cached = peekProductLineCandidates(companyTag);
  if (!cached) return raw;
  return decodeProductLineParam(raw, cached);
}

function scopedSalesmanValue(value: unknown, scope?: SalesmanScope | null) {
  return scopedSalesmanFilterValue(value, scope);
}

export function askContextFromRequest(
  request: Request,
  companyTag: string | null,
  filters: ReportFilters,
  scope?: SalesmanScope | null
): AskContext {
  return {
    request: request,
    companyTag: companyTag,
    year: filterValue(filters.year),
    month: filterValue(filters.month),
    salesman: scopedSalesmanValue(filters.salesman, scope),
    branch: filterValue(filters.branch),
    productLine: decodeReportProductLine(filterValue(filters.productLine), companyTag),
    priceGroup: decodeReportProductLine(filterValue(filters.priceGroup), companyTag),
    salesmanScope: scope,
  };
}

function collectTools(doc: ReportDoc) {
  const seen: Record<string, Record<string, unknown>> = {};
  const order: string[] = [];
  for (let p = 0; p < doc.pages.length; p++) {
    const blocks = doc.pages[p].blocks;
    for (let i = 0; i < blocks.length; i++) {
      const tool = String(blocks[i].tool || "").trim();
      if (!tool || seen[tool]) continue;
      seen[tool] = blocks[i].args || {};
      order.push(tool);
    }
  }
  return { order: order, args: seen };
}

function needsMikeSays(doc: ReportDoc) {
  for (let p = 0; p < doc.pages.length; p++) {
    const blocks = doc.pages[p].blocks;
    for (let i = 0; i < blocks.length; i++) {
      const bind = blocks[i] && blocks[i].bind;
      const path = bind && bind.narrativePath;
      if (path === "mikeSays" || path === "mikeBrief.headline") return true;
    }
  }
  return false;
}

async function loadMikeSays(ctx: AskContext): Promise<string> {
  try {
    const params = new URLSearchParams();
    if (ctx.year && ctx.year !== "all") params.set("year", ctx.year);
    if (ctx.month && ctx.month !== "all") params.set("month", ctx.month);
    if (ctx.salesman && ctx.salesman !== "all") params.set("salesman", ctx.salesman);
    if (ctx.branch && ctx.branch !== "all") params.set("branch", ctx.branch);
    if (ctx.productLine && ctx.productLine !== "all") params.set("productLine", ctx.productLine);
    if (ctx.priceGroup && ctx.priceGroup !== "all") params.set("priceGroup", ctx.priceGroup);
    const qs = params.toString();
    const overviewPath = "/api/executive-overview" + (qs ? "?" + qs : "");
    const actor = readInternalBriefActor(ctx.request) || internalBriefActorFromScope(ctx.salesmanScope) || FAIL_CLOSED_INTERNAL_BRIEF_ACTOR;
    const req = nestedInternalBriefRequest(ctx.request, overviewPath, ctx.companyTag, actor);
    const res = await getExecutiveOverview(req);
    const data = await res.json();
    if (!res.ok || (data && data.error)) return "";
    if (data && data.mikeSays) return String(data.mikeSays);
    if (data && data.mikeBrief && data.mikeBrief.headline) return String(data.mikeBrief.headline);
    return fallbackMorningBrief(data, (data && data.exceptions) || []) || "";
  } catch {
    return "";
  }
}

export async function resolveReportDoc(
  doc: ReportDoc,
  ctx: AskContext
): Promise<ResolvedMap> {
  const tools = collectTools(doc);
  const byTool: Record<string, ResolvedBlock> = {};
  await Promise.all(
    tools.order.map(async function (name) {
      const result = await runAskTool(name, ctx, tools.args[name] || {});
      byTool[name] = {
        ok: !!result.ok,
        error: result.error,
        data: result.data,
        sources: result.sources,
      };
    })
  );

  if (needsMikeSays(doc) && byTool.get_executive_overview && byTool.get_executive_overview.ok) {
    const data = (byTool.get_executive_overview.data || {}) as Record<string, unknown>;
    if (!data.mikeSays) {
      const text = await loadMikeSays(ctx);
      if (text) {
        data.mikeSays = text;
        byTool.get_executive_overview.data = data;
      } else {
        data.mikeSays = fallbackMorningBrief(data, (data.exceptions as any[]) || []);
        byTool.get_executive_overview.data = data;
      }
    }
  }

  const resolved: ResolvedMap = {};
  for (let p = 0; p < doc.pages.length; p++) {
    const blocks = doc.pages[p].blocks;
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      if (!block.tool) {
        resolved[block.id] = { ok: true, data: null };
        continue;
      }
      resolved[block.id] = byTool[block.tool] || { ok: false, error: "Unknown tool" };
    }
  }
  return demoPayload(resolved);
}

export function filtersFromSearch(searchParams: URLSearchParams | { get(name: string): string | null }): ReportFilters {
  return {
    year: String(searchParams.get("year") || "all"),
    month: String(searchParams.get("month") || "all"),
    salesman: String(searchParams.get("salesman") || "all"),
    branch: String(searchParams.get("branch") || "all"),
    productLine: String(searchParams.get("productLine") || "all"),
    priceGroup: String(searchParams.get("priceGroup") || "all"),
  };
}

export function filtersFromBody(body: any): ReportFilters {
  return {
    year: String((body && body.year) || "all"),
    month: String((body && body.month) || "all"),
    salesman: String((body && body.salesman) || "all"),
    branch: String((body && body.branch) || "all"),
    productLine: String((body && body.productLine) || "all"),
    priceGroup: String((body && body.priceGroup) || "all"),
  };
}
