import type { AskContext } from "../askTools";
import { runAskTool } from "../askTools";
import { scopedSalesmanFilterValue, type SalesmanScope } from "../auth/salesmanFilter";
import { decodeProductLineParam } from "../demo/productLineAlias";
import { peekProductLineCandidates } from "../demo/resolveIdentityFilter";
import { demoPayload } from "../demo/session";
import type { DashboardFilters, DashboardLayout, DashboardResolvedMap, ResolvedWidget } from "./types";

function filterValue(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  return text && text !== "all" ? text : "all";
}

function decodeDashboardProductLine(value: string, companyTag: string | null): string {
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
  filters: DashboardFilters,
  scope?: SalesmanScope | null
): AskContext {
  return {
    request: request,
    companyTag: companyTag,
    year: filterValue(filters.year),
    month: filterValue(filters.month),
    salesman: scopedSalesmanValue(filters.salesman, scope),
    branch: filterValue(filters.branch),
    productLine: decodeDashboardProductLine(filterValue(filters.productLine), companyTag),
    priceGroup: decodeDashboardProductLine(filterValue(filters.priceGroup), companyTag),
    salesmanScope: scope,
  };
}

function collectTools(layout: DashboardLayout) {
  const seen: Record<string, Record<string, unknown>> = {};
  const order: string[] = [];
  for (let i = 0; i < layout.widgets.length; i++) {
    const tool = String(layout.widgets[i].tool || "").trim();
    if (!tool || seen[tool]) continue;
    seen[tool] = layout.widgets[i].args || {};
    order.push(tool);
  }
  return { order: order, args: seen };
}

export async function resolveDashboardLayout(
  layout: DashboardLayout,
  ctx: AskContext
): Promise<DashboardResolvedMap> {
  const tools = collectTools(layout);
  const byTool: Record<string, ResolvedWidget> = {};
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
  const resolved: DashboardResolvedMap = {};
  for (let i = 0; i < layout.widgets.length; i++) {
    const widget = layout.widgets[i];
    if (!widget.tool) {
      resolved[widget.id] = { ok: true, data: null };
      continue;
    }
    resolved[widget.id] = byTool[widget.tool] || { ok: false, error: "Unknown tool" };
  }
  return demoPayload(resolved);
}

export function filtersFromSearch(searchParams: URLSearchParams | { get(name: string): string | null }): DashboardFilters {
  return {
    year: String(searchParams.get("year") || "all"),
    month: String(searchParams.get("month") || "all"),
    salesman: String(searchParams.get("salesman") || "all"),
    branch: String(searchParams.get("branch") || "all"),
    productLine: String(searchParams.get("productLine") || "all"),
    priceGroup: String(searchParams.get("priceGroup") || "all"),
  };
}

export function filtersFromBody(body: any): DashboardFilters {
  return {
    year: String((body && body.year) || "all"),
    month: String((body && body.month) || "all"),
    salesman: String((body && body.salesman) || "all"),
    branch: String((body && body.branch) || "all"),
    productLine: String((body && body.productLine) || "all"),
    priceGroup: String((body && body.priceGroup) || "all"),
  };
}
