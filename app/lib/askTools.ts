import { GET as getExecutiveOverview } from "../api/executive-overview/route";
import { GET as getSalesScorecard } from "../api/sales-scorecard/route";
import { GET as getSalespersonScorecard } from "../api/salesperson-scorecard/route";
import { GET as getCustomerScorecard } from "../api/customer-scorecard/route";
import { GET as getVendorScorecard } from "../api/vendor-scorecard/route";
import { GET as getInvoiceKpis } from "../api/kpis/route";
import { GET as getWhatIfSummary } from "../api/what-if/summary/route";
import { GET as getTopCustomers } from "../api/top-customers/route";
import { GET as getTopProducts } from "../api/top-products/route";
import { GET as getOpenOrders } from "../api/open-orders/route";
import { GET as getQuotes } from "../api/quotes/route";
import { GET as getArOpen } from "../api/ar/open/route";
import { GET as getApOpen } from "../api/ap/open/route";
import { GET as getGlOverview } from "../api/gl/overview/route";
import { GET as getGlRatios } from "../api/gl/ratios/route";
import { GET as getGlCashFlow } from "../api/gl/cash-flow/route";
import { GET as getInvoiceMargin } from "../api/invoice/margin/route";
import { GET as getInvoiceFreight } from "../api/invoice/freight/route";
import { GET as getInvoiceMarginLeak } from "../api/invoice/margin-leak/route";
import {
  shapeAskExecutiveOverview,
  shapeAskSalesScorecard,
  shapeAskSalespersonScorecard,
} from "./askToolShape";
import { dashHref } from "./dashHref";
import { loadLateInbound, loadPurchasingOverview } from "./purchasingLib";
import { askPurchasingReceiptPayload, askVendor360ReceiptPayload } from "./receiptFeed";
import { parsePurchasingQuery } from "./purchasingQuery";
import { loadReturnsOverview } from "./returnsLib";
import { parseReturnsQuery } from "./returnsQuery";
import { buildGmroi, buildLacking, buildOverview, loadInventoryBundle } from "./inventoryLib";
import { parseInventoryQuery } from "./inventoryQuery";
import { loadBackorders } from "./opsLib";
import { loadOverviewCore as loadOpsOverview } from "./opsOverviewCore";
import { parseOpsQuery } from "./opsQuery";
import { loadCustomer360 } from "./mikes360/customer360";
import { loadProductLine360 } from "./mikes360/productLine360";
import { loadSalesman360 } from "./mikes360/salesman360";
import { loadVendor360 } from "./mikes360/vendor360";
import { loadProduct360 } from "./mikes360/product360";
import { tenantQualifiedSku } from "./mikes360/productDrillHref";
import { askMikePrediction } from "./predictive/public";
import { runPredictions } from "./predictive/run";
import {
  destForApQuestion,
  destForArQuestion,
  destForGlQuestion,
  destForInventoryQuestion,
  destForOperationsQuestion,
  destForPurchasingQuestion,
} from "./whatIf/promptCatalog";
import { encodeWhatIf, parseWhatIfParam, parseWhatIfQuestion } from "./whatIf/scenario";
import { COLLECTIONS_ASK_TOOLS } from "./collections/askTools";
import { CRM_ASK_TOOLS } from "./crm/askTools";
import { scopedSalesmanFilterValue, type SalesmanScope } from "./auth/salesmanFilter";
import {
  FAIL_CLOSED_INTERNAL_BRIEF_ACTOR,
  internalBriefActorFromScope,
  nestedInternalBriefRequest,
  readInternalBriefActor,
} from "./auth/sessionTenant";
import {
  ALL_TENANTS_SELECTION,
  isPickOneTenantError,
  PICK_ONE_COMPANY,
  PICK_ONE_TENANT,
  TENANT_QUERY_PARAM,
  TENANT_REQUEST_PARAM_KEYS,
} from "./tenantScopeConstants";
import { defaultAskYear } from "./years";
import { querySalesmanScope, salesmanUiFromTenantScope } from "./tenant-scope";
import type { TenantScope } from "./tenant-scope";
import { resolveScopedTenantTags, withScopedTenantTags } from "./tenantScopeQuery";
import { loadWhyDownDrivers, whyDownLoadInputFromContext } from "./bi/whyDownLoad";
import { decodeProductLineParam } from "./demo/productLineAlias";
import { overlaySkuAlias, decodeSkuParam } from "./demo/skuAlias";
import { loadProductLineCandidates, peekProductLineCandidates, peekSkuPrefixCandidates } from "./demo/resolveIdentityFilter";
import { peekRememberedProductLineCandidates } from "./demo/productLineAlias";
import { parseProductToken } from "./productFilter";
import { splitTenantQualifiedFilter } from "./tenantQualifiedFilter";
import { sessionDemoEnabled } from "./demo/session";
import {
  applyScorecardWhyDownHouse,
  isScorecardWhyDownMetric,
  overlayWhyDownAskPayload,
  parseWhyDownCompare,
} from "./bi/whyDown";
import { hrefHasProductFilter, overlayAskSalesmanHref } from "./ask/display";
import { askTopN, namedRepFromQuestion, rangeFromYearMonth, type AskPeriodKey } from "./ask/period";
import { askSalesHrefRange, matchAskSalesmanRow, shapeAskSalesBook } from "./ask/salesAnswer";
import { getSql } from "./db";
import { loadInvoiceOverviewRepNames, loadInvoiceOverviewSales } from "./invoiceOverviewLoad";
import { runtimeCacheGetOrLoad, runtimeCacheKey } from "./runtimeCache";
import { GL_ROLE_DENIED, hasGlAccessFromSalesmanByTenant } from "./glAccess";

export type AskSource = { label: string; href: string; metric?: string };
export type AskNextStep = { label: string; href: string };

export type AskToolResult = {
  ok: boolean;
  error?: string;
  status?: number;
  data?: any;
  sources?: AskSource[];
  nextSteps?: AskNextStep[];
};

export function isAskToolAuthDenied(result: { ok: boolean; status?: number; error?: string }): boolean {
  if (result.ok) return false;
  if (result.status === 401 || result.status === 403) return true;
  const err = String(result.error || "").trim().toLowerCase();
  return err === "unauthorized" || err === "forbidden";
}

export type AskContext = {
  request: Request;
  companyTag: string | null;
  tenantScope?: TenantScope;
  tenantId?: string | null;
  year: string;
  month: string;
  salesman: string;
  branch: string;
  productLine?: string;
  priceGroup?: string;
  customer?: string;
  vendor?: string;
  product?: string;
  allowedTabs?: string[] | null;
  isMaster?: boolean;
  scope?: import("./auth/crmRoles").CrmBookScope | null;
  question?: string;
  whyDownContext?: unknown;
  salesmanScope?: SalesmanScope | null;
  hasGlAccess?: boolean;
  from?: string;
  to?: string;
  periodKey?: AskPeriodKey | string;
  periodLabel?: string;
  sortDesc?: boolean;
  periodLocked?: boolean;
  crmProductAllowed?: boolean;
  demo?: boolean;
};

export type AskToolDef = {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description?: string }>;
    required?: string[];
  };
  run: (ctx: AskContext, args: Record<string, unknown>) => Promise<AskToolResult>;
};

const FILTER_PROPS: Record<string, { type: string; description: string }> = {
  year: { type: "string", description: "Override sidebar year, or all" },
  month: { type: "string", description: "Override sidebar month 1-12, or all" },
  salesman: { type: "string", description: "Override sidebar salesman, or all" },
  branch: { type: "string", description: "Override sidebar branch, or all" },
  productLine: { type: "string", description: "Override sidebar Product Line (csv), or all" },
  priceGroup: { type: "string", description: "Override sidebar Price Group (csv), or all" },
};

function schema(extra?: Record<string, { type: string; description?: string }>) {
  return {
    type: "object" as const,
    properties: Object.assign({}, FILTER_PROPS, extra || {}),
  };
}

function overrideFilter(current: string, next: unknown) {
  if (next == null) return current;
  const text = String(next).trim();
  if (!text) return current;
  if (text === "all") return "";
  return text;
}

function inboundAskTenant(ctx: AskContext): string | undefined {
  try {
    const search = new URL(ctx.request.url).searchParams;
    for (let i = 0; i < TENANT_REQUEST_PARAM_KEYS.length; i++) {
      const raw = String(search.get(TENANT_REQUEST_PARAM_KEYS[i]) || "").trim();
      if (raw && raw.toLowerCase() !== ALL_TENANTS_SELECTION) return raw;
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

function askTenantOpts(ctx: AskContext) {
  return {
    companyTag: ctx.companyTag,
    tenantScope: ctx.tenantScope || null,
    tenantTags: ctx.tenantScope && ctx.tenantScope.tenantTags ? ctx.tenantScope.tenantTags : undefined,
  };
}

function denyEmptyAskScope(ctx: AskContext) {
  resolveScopedTenantTags(askTenantOpts(ctx));
}

function askTenantParam(ctx: AskContext): string | undefined {
  const scope = ctx.tenantScope;
  if (scope && scope.mode === "combined") return undefined;
  if (scope && scope.mode === "single" && scope.primary && scope.primary.tag) {
    const tag = String(scope.primary.tag).trim();
    if (tag) return tag;
  }
  const company = String(ctx.companyTag || "").trim();
  if (company && company.toLowerCase() !== ALL_TENANTS_SELECTION) return company;
  return inboundAskTenant(ctx);
}

function askProductCandidates(companyTag?: string | null) {
  return (
    peekSkuPrefixCandidates(companyTag == null ? null : companyTag) ||
    peekProductLineCandidates(companyTag == null ? null : companyTag) ||
    peekRememberedProductLineCandidates(companyTag == null ? null : companyTag)
  );
}

/** Decoded warehouse SKU for API / SQL. Never use this on visible chip hrefs. */
export function askProductParam(ctx: AskContext): string | undefined {
  const raw = String(ctx.product || "").trim();
  if (!raw || raw.toLowerCase() === "all") return undefined;
  const decoded = decodeAskSku(raw, ctx.companyTag, ctx.demo);
  if (!decoded || decoded.toLowerCase() === "all") return undefined;
  return tenantQualifiedSku({ tenant: askTenantParam(ctx) }, decoded);
}

/** Page / Demo alias for chip and source hrefs. Overlay a real SKU only in Demo. */
export function askProductHrefParam(ctx: AskContext): string | undefined {
  const raw = String(ctx.product || "").trim();
  if (!raw || raw.toLowerCase() === "all") return undefined;
  if (!ctx.demo) return tenantQualifiedSku({ tenant: askTenantParam(ctx) }, raw);
  const parts = splitTenantQualifiedFilter(raw);
  const code = parts.value || raw;
  const cached = askProductCandidates(ctx.companyTag);
  const visible = cached ? overlaySkuAlias(code, cached, ctx.companyTag) : code;
  if (!visible || visible.toLowerCase() === "all") return undefined;
  return tenantQualifiedSku({ tenant: parts.tenant || askTenantParam(ctx) }, visible);
}

export function askSalesmanParam(ctx: AskContext): string | undefined {
  const scope = ctx.tenantScope;
  if (scope && scope.mode === "combined") {
    // Fully restricted: emit every assigned pair (cpg:44,bf:18). Mixed /
    // unrestricted combined stays omitted so a leftover JWT code cannot
    // re-narrow the other tenant.
    const ui = salesmanUiFromTenantScope(scope);
    if (ui.salesmanUserType === "salesman" && ui.salesmanAssignedCodes.length) {
      return ui.salesmanAssignedCodes.join(",");
    }
    return undefined;
  }
  const raw = String(ctx.salesman || "").trim();
  if (raw && raw.toLowerCase() !== "all") return raw;
  return undefined;
}

function withFilters(ctx: AskContext, args: Record<string, unknown>): AskContext {
  // periodLocked is sales-book + explicit period only. Other tools (GP% in 2025) keep year/month overrides.
  const locked = !!ctx.periodLocked;
  return {
    request: ctx.request,
    companyTag: ctx.companyTag,
    tenantScope: ctx.tenantScope,
    tenantId: ctx.tenantId,
    year: locked ? ctx.year : overrideFilter(ctx.year, args.year),
    month: locked ? ctx.month : overrideFilter(ctx.month, args.month),
    salesman: scopedSalesmanFilterValue(
      overrideFilter(ctx.salesman, args.salesman),
      ctx.tenantScope ? querySalesmanScope(ctx.tenantScope) : ctx.salesmanScope
    ),
    branch: overrideFilter(ctx.branch, args.branch),
    productLine: decodeAskProductLine(overrideFilter(ctx.productLine || "", args.productLine), ctx.companyTag),
    priceGroup: decodeAskProductLine(overrideFilter(ctx.priceGroup || "", args.priceGroup), ctx.companyTag),
    customer: overrideFilter(ctx.customer || "", args.customer),
    vendor: overrideFilter(ctx.vendor || "", args.vendor),
    product: overrideFilter(ctx.product || "", args.product),
    allowedTabs: ctx.allowedTabs,
    isMaster: ctx.isMaster,
    scope: ctx.scope,
    question: ctx.question,
    whyDownContext: ctx.whyDownContext,
    salesmanScope: ctx.salesmanScope,
    hasGlAccess: ctx.hasGlAccess,
    from: ctx.from,
    to: ctx.to,
    periodKey: ctx.periodKey,
    periodLabel: ctx.periodLabel,
    sortDesc: ctx.sortDesc,
    periodLocked: ctx.periodLocked,
    crmProductAllowed: ctx.crmProductAllowed,
    demo: ctx.demo,
  };
}

function scopedCustomer(ctx: AskContext, args: Record<string, unknown>) {
  return argText(args, "customer") || (ctx.customer && ctx.customer !== "all" ? String(ctx.customer).trim() : "");
}

function scopedVendor(ctx: AskContext, args: Record<string, unknown>) {
  return argText(args, "vendor") || (ctx.vendor && ctx.vendor !== "all" ? String(ctx.vendor).trim() : "");
}

function scopedProductFilter(ctx: AskContext, args: Record<string, unknown>) {
  const raw =
    argText(args, "product") || argText(args, "prod") || (ctx.product && ctx.product !== "all" ? String(ctx.product).trim() : "");
  const parsed = parseProductToken(raw);
  return { product: parsed.product || "", productTenant: parsed.productTenant };
}

function decodeAskSku(value: string, companyTag?: string | null, demoOn?: boolean): string {
  const raw = String(value || "").trim();
  if (!raw || raw.toLowerCase() === "all") return raw;
  if (!demoOn) return raw;
  const cached = askProductCandidates(companyTag);
  if (!cached) return raw;
  return decodeSkuParam(raw, cached);
}

function scopedProductLine(ctx: AskContext, args: Record<string, unknown>) {
  const raw =
    argText(args, "productLine") || (ctx.productLine && ctx.productLine !== "all" ? String(ctx.productLine).trim() : "");
  if (!raw) return "";
  const first = raw.indexOf(",") >= 0 ? raw.split(",")[0].trim() : raw;
  return decodeAskProductLine(first, ctx.companyTag);
}

function decodeAskProductLine(value: string, companyTag?: string | null): string {
  const raw = String(value || "").trim();
  if (!raw || raw.toLowerCase() === "all") return raw;
  const cached = peekProductLineCandidates(companyTag == null ? null : companyTag);
  if (!cached) return raw;
  return decodeProductLineParam(raw, cached);
}

function argText(args: Record<string, unknown>, key: string) {
  const text = String(args[key] == null ? "" : args[key]).trim();
  return text && text !== "all" ? text : "";
}

export function askSearchParams(
  ctx: AskContext,
  extra?: Record<string, string | undefined>,
  opts?: { omitSalesman?: boolean }
) {
  const params = new URLSearchParams();
  const tenant = askTenantParam(ctx);
  if (tenant) params.set(TENANT_QUERY_PARAM, tenant);
  const extraFrom = extra && extra.from;
  const extraTo = extra && extra.to;
  if (extraFrom && extraTo) {
    params.set("from", String(extraFrom).trim());
    params.set("to", String(extraTo).trim());
  } else {
    const year = defaultAskYear(ctx.year);
    if (year) params.set("year", year);
    if (ctx.month && ctx.month !== "all") params.set("month", ctx.month);
  }
  const salesman = opts && opts.omitSalesman ? "" : askSalesmanParam(ctx);
  if (salesman) params.set("salesman", salesman);
  if (ctx.branch && ctx.branch !== "all") params.set("branch", ctx.branch);
  if (ctx.productLine && ctx.productLine !== "all") params.set("productLine", ctx.productLine);
  if (ctx.priceGroup && ctx.priceGroup !== "all") params.set("priceGroup", ctx.priceGroup);
  if (extra) {
    const keys = Object.keys(extra);
    for (let i = 0; i < keys.length; i++) {
      const value = extra[keys[i]];
      if (value != null && String(value).trim() && String(value).trim() !== "all") {
        params.set(keys[i], String(value).trim());
      }
    }
  }
  return params;
}

function nestedActor(ctx: AskContext) {
  return readInternalBriefActor(ctx.request) || internalBriefActorFromScope(ctx.salesmanScope) || FAIL_CLOSED_INTERNAL_BRIEF_ACTOR;
}

function askRequest(ctx: AskContext, path: string, extra?: Record<string, string | undefined>) {
  const omitSalesman = path.indexOf("/api/gl/") === 0;
  const qs = askSearchParams(ctx, extra, omitSalesman ? { omitSalesman: true } : undefined).toString();
  const pathWithQs = path + (qs ? "?" + qs : "");
  return nestedInternalBriefRequest(ctx.request, pathWithQs, ctx.companyTag, nestedActor(ctx));
}

function href(ctx: AskContext, path: string, extra?: Record<string, string | undefined>) {
  const extraFrom = extra && extra.from;
  const extraTo = extra && extra.to;
  const useRange = !!(extraFrom && extraTo);
  return dashHref(
    path,
    {
      year: useRange ? "" : defaultAskYear(ctx.year),
      month: useRange ? "" : ctx.month,
      salesman: askSalesmanParam(ctx),
      branch: ctx.branch,
      productLine: ctx.productLine,
      priceGroup: ctx.priceGroup,
      tenant: askTenantParam(ctx),
    },
    extra
  );
}

export function askDashHref(ctx: AskContext, path: string, extra?: Record<string, string | undefined>) {
  return href(ctx, path, extra);
}

const PRODUCT_ARG = {
  type: "string",
  description: "Optional product/SKU; uses the page-selected product when omitted",
};

function askProductQueryExtra(ctx: AskContext, extra?: Record<string, string | undefined>) {
  const product = askProductParam(ctx);
  if (!product) return extra;
  return Object.assign({}, extra || {}, { product: product });
}

function askProductHrefExtra(ctx: AskContext, extra?: Record<string, string | undefined>) {
  const product = askProductHrefParam(ctx);
  if (!product) return extra;
  return Object.assign({}, extra || {}, { product: product });
}

function visibleHref(
  ctx: AskContext,
  path: string,
  extra?: Record<string, string | undefined>,
  overlayOn?: boolean
) {
  const link = href(ctx, path, extra);
  return overlayOn ? overlayAskSalesmanHref(link) : link;
}

function firstN(rows: unknown, n: number) {
  return Array.isArray(rows) ? rows.slice(0, n) : [];
}

function pick(obj: any, keys: string[]) {
  const out: Record<string, unknown> = {};
  if (!obj) return out;
  for (let i = 0; i < keys.length; i++) out[keys[i]] = obj[keys[i]];
  return out;
}

const ASK_PUBLIC_TOOL_ERRORS = new Set([
  PICK_ONE_TENANT,
  PICK_ONE_COMPANY,
  "Select a tenant",
  GL_ROLE_DENIED,
  "Forbidden",
  "Unauthorized",
]);

function looksLikeDriverText(text: string): boolean {
  return /relation |does not exist|permission denied|TODO\(backend\)|postgres:\/\/|zz_sentinel|invalid API key|syntax error at/i.test(
    String(text || "")
  );
}

/** Model-facing tool error. Allowlisted auth copy stays; driver/SQL text does not. */
export function askFailedError(error: unknown, fallback = "Request failed"): string {
  const fallbackText = String(fallback || "Request failed");
  const text =
    error && typeof error === "object" && "message" in error
      ? String((error as { message?: unknown }).message || "").trim()
      : String(error == null ? "" : error).trim();
  if (isPickOneTenantError(error) || isPickOneTenantError(text)) return PICK_ONE_TENANT;
  if (ASK_PUBLIC_TOOL_ERRORS.has(text)) return text;
  if (error instanceof Error) return fallbackText;
  if (!text) return fallbackText;
  if (looksLikeDriverText(text)) return fallbackText;
  return text;
}

async function callGet(
  handler: (req: Request) => Promise<Response>,
  ctx: AskContext,
  path: string,
  extra?: Record<string, string | undefined>
): Promise<AskToolResult> {
  try {
    const res = await handler(askRequest(ctx, path, extra));
    const data = await res.json();
    if (!res.ok || (data && data.error)) {
      return {
        ok: false,
        status: res.status,
        error: askFailedError((data && data.error) || "Request failed", "Request failed"),
      };
    }
    return { ok: true, data: data };
  } catch (e: unknown) {
    return { ok: false, error: askFailedError(e, "Request failed") };
  }
}

function failed(error: unknown, fallback = "Request failed"): AskToolResult {
  return { ok: false, error: askFailedError(error, fallback) };
}

function isAskGlTool(name: string): boolean {
  return name === "get_gl_overview" || name === "get_gl_ratios" || name === "get_gl_cash_flow";
}

/** Same salesman lock as requireGlRead. Own restriction only — never the sidebar selection. */
export function refuseGl(ctx: AskContext): AskToolResult | null {
  if (ctx.hasGlAccess === false) {
    return { ok: false, status: 403, error: GL_ROLE_DENIED };
  }
  if (ctx.hasGlAccess === true) return null;
  const scope = ctx.tenantScope;
  if (!scope) return null;
  if (hasGlAccessFromSalesmanByTenant(scope.tenantTags, scope.salesmanByTenant)) return null;
  return { ok: false, status: 403, error: GL_ROLE_DENIED };
}

function source(label: string, hrefValue: string, metric?: string): AskSource {
  const src: AskSource = { label: label, href: hrefValue };
  if (metric) src.metric = metric;
  return src;
}

function step(label: string, hrefValue: string): AskNextStep {
  return { label: label, href: hrefValue };
}

function hrefFromRaw(ctx: AskContext, raw: unknown) {
  const text = String(raw || "").trim();
  if (!text) return "";
  if (/^https?:\/\//i.test(text)) return text;
  const q = text.indexOf("?");
  const path = q >= 0 ? text.slice(0, q) : text;
  const extra: Record<string, string | undefined> = {};
  if (q >= 0) {
    const params = new URLSearchParams(text.slice(q + 1));
    params.forEach(function (value, key) {
      extra[key] = value;
    });
  }
  return href(ctx, path, extra);
}

function stepsFromRows(ctx: AskContext, rows: unknown, limit: number): AskNextStep[] {
  const out: AskNextStep[] = [];
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length && out.length < limit; i++) {
    const row = list[i] || {};
    const link = hrefFromRaw(ctx, row.href);
    const label = String(row.action || row.title || row.name || row.detail || "").trim();
    if (!link || !label) continue;
    let found = false;
    for (let j = 0; j < out.length; j++) {
      if (out[j].href === link) {
        found = true;
        break;
      }
    }
    if (!found) out.push(step(label, link));
  }
  return out;
}

function withDefaultSteps(existing: AskNextStep[], extras: AskNextStep[]) {
  const out = existing.slice();
  for (let i = 0; i < extras.length && out.length < 3; i++) {
    const next = extras[i];
    if (!next || !next.href || !next.label) continue;
    let found = false;
    for (let j = 0; j < out.length; j++) {
      if (out[j].href === next.href) {
        found = true;
        break;
      }
    }
    if (!found) out.push(next);
  }
  return out.slice(0, 3);
}

function whatIfAllowed(ctx: AskContext) {
  if (ctx.isMaster) return true;
  if (!Array.isArray(ctx.allowedTabs)) return true;
  return ctx.allowedTabs.indexOf("what-if") >= 0;
}

function scenarioFromToolArgs(args: Record<string, unknown> | null | undefined, question: string) {
  const fromQuestion = parseWhatIfQuestion(String((args && args.question) || question || ""));
  if (fromQuestion) return fromQuestion;
  const kind = String((args && args.kind) || "");
  const amount = Number(args && args.amount);
  const hold = args && args.hold === "sales" ? "sales" : "cost";
  if (kind === "gp-points" || kind === "gp-target") return parseWhatIfParam(kind + ":" + amount + ":" + hold);
  if (
    String(kind).indexOf("oo-") === 0 ||
    kind === "quote-convert" ||
    String(kind).indexOf("ret-") === 0 ||
    String(kind).indexOf("gl-") === 0 ||
    String(kind).indexOf("ar-") === 0 ||
    String(kind).indexOf("ap-") === 0 ||
    String(kind).indexOf("inv-") === 0
  ) {
    const n = Number.isFinite(amount) && amount ? amount : 1;
    return parseWhatIfParam(kind + ":" + n);
  }
  return parseWhatIfParam(kind + ":" + amount);
}

const ASK_TOOLS: AskToolDef[] = [
  {
    name: "get_executive_overview",
    description:
      "Company health snapshot: this week vs last week to date (LWTD, matched elapsed days) / last full week / MTD / YTD sales and GP, AR/AP, inventory, fill rate, shorts, expiring quotes. When a month is named, MTD is that month and YTD is Jan 1 through the end of that month (or today if it is the current month).",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const result = await callGet(getExecutiveOverview, scoped, "/api/executive-overview", {
        skipNarrative: "1",
      });
      if (!result.ok) return result;
      const d = result.data || {};
      return {
        ok: true,
        data: shapeAskExecutiveOverview(d),
        sources: [source("Morning Briefing", href(scoped, "/executive-overview"), "YTD/MTD KPIs + exceptions")],
        nextSteps: withDefaultSteps(stepsFromRows(scoped, d.exceptions, 3), [
          step("Open Morning Briefing", href(scoped, "/executive-overview")),
          step("Open Sales Scorecard", href(scoped, "/executive-scorecards/sales")),
        ]),
      };
    },
  },
  {
    name: "get_sales_scorecard",
    description: "YTD sales grade plus sales $, GP$, GP%, customers, and avg invoice vs LYTD.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const result = await callGet(getSalesScorecard, scoped, "/api/sales-scorecard");
      if (!result.ok) return result;
      return {
        ok: true,
        data: shapeAskSalesScorecard(result.data),
        sources: [source("Sales Scorecard", href(scoped, "/executive-scorecards/sales"), "YTD grade vs LYTD")],
        nextSteps: [
          step("Open Sales Scorecard", href(scoped, "/executive-scorecards/sales")),
          step("Salesman 360", href(scoped, "/mikes-360/salesman")),
          step("Invoice Overview", href(scoped, "/invoice-dash/overview")),
        ],
      };
    },
  },
  {
    name: "get_sales",
    description:
      "Sales $ by salesman (net of credits) for a server-resolved America/New_York range: today, yday/yesterday, this week (Monday through today), last week, last N days / past N days (today-(N-1) through today), MTD, QTD, Q1–Q4, YTD, last month, last year, named months, or explicit from/to. Period is set in code from the question — do not pass year/month. Returns period, startDate, endDate, total, lastInvoiceDate, and per-rep rows that sum to the total. Today with no invoices is $0.00 plus the last invoice date. Restricted reps see only their own book. Always scoped to the session TenantScope.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      if (!scoped.tenantScope) {
        return { ok: false, status: 400, error: PICK_ONE_TENANT };
      }
      const fallbackRange = rangeFromYearMonth(scoped.year, scoped.month === "all" ? "" : scoped.month);
      const from = String(scoped.from || "").trim() || fallbackRange.startDate;
      const to = String(scoped.to || "").trim() || fallbackRange.endDate;
      const range = from && to ? askSalesHrefRange({ startDate: from, endDate: to }) : undefined;
      const overviewHref = href(scoped, "/invoice-dash/overview", range);
      const salesman = scoped.tenantScope.mode === "combined" ? null : askSalesmanParam(scoped) || null;
      const branch = scoped.branch && scoped.branch !== "all" ? scoped.branch : null;
      const productLine = scoped.productLine && scoped.productLine !== "all" ? scoped.productLine : null;
      const priceGroup = scoped.priceGroup && scoped.priceGroup !== "all" ? scoped.priceGroup : null;
      const cacheKey = runtimeCacheKey([
        "ask-sales-book",
        scoped.tenantScope.cacheKey,
        from,
        to,
        salesman,
        branch,
        productLine,
        priceGroup,
      ]);
      const loaded = await runtimeCacheGetOrLoad(cacheKey, function () {
        return loadInvoiceOverviewSales({
          sql: getSql() as any,
          scope: scoped.tenantScope as NonNullable<typeof scoped.tenantScope>,
          startDate: from,
          endDate: to,
          salesman: salesman,
          branch: branch,
          productLine: productLine,
          priceGroup: priceGroup,
        });
      });
      const book = shapeAskSalesBook(
        {
          rows: loaded.rows,
          total: loaded.total,
          invoiceCount: loaded.invoiceCount,
          periodKey: scoped.periodKey,
          periodLabel: scoped.periodLabel,
          startDate: loaded.startDate || scoped.from,
          endDate: loaded.endDate || scoped.to,
          lastInvoiceDate: loaded.lastInvoiceDate,
        },
        {
          scope: scoped.tenantScope,
          sortDesc: scoped.sortDesc !== false,
          topN: askTopN(String(scoped.question || "")),
          question: scoped.question,
        }
      );
      const named = namedRepFromQuestion(String(scoped.question || ""));
      let roster: unknown = null;
      if (named && !matchAskSalesmanRow(book.rows, named)) {
        const rosterKey = runtimeCacheKey([
          "ask-sales-roster",
          scoped.tenantScope.cacheKey,
          salesman,
          branch,
          productLine,
          priceGroup,
        ]);
        roster = await runtimeCacheGetOrLoad(rosterKey, function () {
          return loadInvoiceOverviewRepNames({
            sql: getSql() as any,
            scope: scoped.tenantScope as NonNullable<typeof scoped.tenantScope>,
          });
        });
      }
      return {
        ok: true,
        data: roster ? Object.assign({}, book, { roster: roster }) : book,
        sources: [source("Sales by salesman", overviewHref, "sales $ / invoices")],
        nextSteps: [
          step("Open Invoice Overview", overviewHref),
          step("Top customers", href(scoped, "/invoice-dash/top-customers", range)),
        ],
      };
    },
  },
  {
    name: "get_top_customers",
    description:
      "Top customers by sales $ for a server-resolved America/New_York range: today, last N days, MTD, YTD, last month, named months, or explicit from/to. Period is set in code from the question — do not pass year/month. Returns period, startDate, endDate, the full period total, and per-customer rows. Always scoped to the session TenantScope.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const from = String(scoped.from || "").trim();
      const to = String(scoped.to || "").trim();
      const range = from && to ? askSalesHrefRange({ startDate: from, endDate: to }) : undefined;
      const askedN = askTopN(String(scoped.question || ""));
      const limit = askedN ? Math.min(askedN, 25) : 12;
      const extra: Record<string, string | undefined> = {};
      if (askedN) extra.limit = String(limit);
      if (from && to) {
        extra.from = from;
        extra.to = to;
      }
      const result = await callGet(getTopCustomers, scoped, "/api/top-customers", extra);
      if (!result.ok) return result;
      const d = result.data || {};
      const customers = Array.isArray(d.customers) ? d.customers : [];
      let total = 0;
      for (let i = 0; i < customers.length; i++) total += Number(customers[i] && customers[i].sales) || 0;
      if (from && to && scoped.tenantScope) {
        const salesman = scoped.tenantScope.mode === "combined" ? null : askSalesmanParam(scoped) || null;
        const branch = scoped.branch && scoped.branch !== "all" ? scoped.branch : null;
        const productLine = scoped.productLine && scoped.productLine !== "all" ? scoped.productLine : null;
        const priceGroup = scoped.priceGroup && scoped.priceGroup !== "all" ? scoped.priceGroup : null;
        const cacheKey = runtimeCacheKey([
          "ask-sales-book",
          scoped.tenantScope.cacheKey,
          from,
          to,
          salesman,
          branch,
          productLine,
          priceGroup,
        ]);
        const loaded = await runtimeCacheGetOrLoad(cacheKey, function () {
          return loadInvoiceOverviewSales({
            sql: getSql() as any,
            scope: scoped.tenantScope as NonNullable<typeof scoped.tenantScope>,
            startDate: from,
            endDate: to,
            salesman: salesman,
            branch: branch,
            productLine: productLine,
            priceGroup: priceGroup,
          });
        });
        if (loaded && Number.isFinite(Number(loaded.total))) total = Number(loaded.total) || 0;
      }
      return {
        ok: true,
        data: {
          total: total,
          customers: firstN(customers, limit),
          periodKey: scoped.periodKey,
          periodLabel: scoped.periodLabel,
          startDate: from || undefined,
          endDate: to || undefined,
        },
        sources: [source("Top Customers", href(scoped, "/invoice-dash/top-customers", range), "customer sales $")],
        nextSteps: [
          step("Open Top Customers", href(scoped, "/invoice-dash/top-customers", range)),
          step("Invoice Overview", href(scoped, "/invoice-dash/overview", range)),
        ],
      };
    },
  },
  {
    name: "get_top_products",
    description: "Top products by sales $, units, or GP$ for the sidebar window.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const result = await callGet(getTopProducts, scoped, "/api/top-products");
      if (!result.ok) return result;
      const d = result.data || {};
      const products = Array.isArray(d.products) ? d.products : [];
      let total = 0;
      for (let i = 0; i < products.length; i++) total += Number(products[i] && products[i].sales) || 0;
      return {
        ok: true,
        data: {
          total: total,
          products: firstN(products, 12),
        },
        sources: [source("Top Products", href(scoped, "/invoice-dash/top-products"), "product sales $")],
        nextSteps: [
          step("Open Top Products", href(scoped, "/invoice-dash/top-products")),
          step("Invoice Overview", href(scoped, "/invoice-dash/overview")),
        ],
      };
    },
  },
  {
    name: "get_salesperson_scorecard",
    description:
      "Score one salesperson (or the top book by sales) vs peer reps for the sidebar year/month window (month set = that month, not calendar YTD): sales $, GP$, YoY growth, invoice count, GP%. Use the query sales total; do not add the rows.",
    parameters: schema({
      salesperson: {
        type: "string",
        description: "Salesperson name or code; omit for the page-selected or top book by sales",
      },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const salesperson = argText(args, "salesperson");
      const extra = salesperson ? { salesperson: salesperson } : undefined;
      const result = await callGet(getSalespersonScorecard, scoped, "/api/salesperson-scorecard", extra);
      if (!result.ok) return result;
      const d = result.data || {};
      const selectedHref =
        d.selected && d.selected.salesman
          ? href(scoped, "/executive-scorecards/salesperson", { salesperson: d.selected.salesman })
          : href(scoped, "/executive-scorecards/salesperson");
      return {
        ok: true,
        data: shapeAskSalespersonScorecard(d),
        sources: [source("Salesperson Scorecard", selectedHref, "selected rep vs peers")],
        nextSteps: [
          step("Open this salesperson scorecard", selectedHref),
          step("Salesman 360", href(scoped, "/mikes-360/salesman", d.selected && d.selected.salesman ? { salesman: d.selected.salesman } : salesperson ? { salesman: salesperson } : undefined)),
          step("Sales Scorecard", href(scoped, "/executive-scorecards/sales")),
        ],
      };
    },
  },
  {
    name: "get_customer_scorecard",
    description: "Score one customer (or the top account by sales) vs peers: sales, GP%, growth, on-time, conversion.",
    parameters: schema({
      customer: { type: "string", description: "Customer number or name; omit for the page-selected or top account" },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const customer = scopedCustomer(scoped, args);
      const extra = customer ? { customer: customer } : undefined;
      const result = await callGet(getCustomerScorecard, scoped, "/api/customer-scorecard", extra);
      if (!result.ok) return result;
      const d = result.data || {};
      const selectedHref = d.selected && d.selected.cust
        ? href(scoped, "/executive-scorecards/customer", { customer: d.selected.cust })
        : href(scoped, "/executive-scorecards/customer");
      return {
        ok: true,
        data: {
          vsLabel: d.vsLabel,
          peers: d.peers,
          selected: d.selected,
          mom: d.mom,
        },
        sources: [source("Customer Scorecard", selectedHref, "selected account vs peers")],
        nextSteps: [
          step("Open this customer scorecard", selectedHref),
          step("Customer 360", href(scoped, "/mikes-360/customer", d.selected && d.selected.cust ? { customer: d.selected.cust } : extra)),
        ],
      };
    },
  },
  {
    name: "get_customer_360",
    description:
      "Customer 360 for one account: identity, YTD/LYTD sales and GP, open AR + aging, open orders, outstanding quotes, scorecard grade, health (Healthy / Mixed / Strained / Unscored / At risk), risks, and recommended actions. Prefer this when the user asks about one customer. brief.health is authoritative — never treat an unscored scorecard or ~$0 YTD as Healthy just because risks are empty.",
    parameters: schema({
      customer: { type: "string", description: "Customer number or name; uses the page-selected customer when omitted" },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const customer = scopedCustomer(scoped, args);
      try {
        denyEmptyAskScope(scoped);
        const data = await loadCustomer360({
          request: scoped.request,
          companyTag: scoped.companyTag,
          tenantScope: scoped.tenantScope,
          year: scoped.year,
          month: scoped.month,
          salesman: scoped.salesman,
          branch: scoped.branch,
          customer: customer,
          skipNarrative: true,
        });
        const selectedHref = data.identity
          ? href(scoped, "/mikes-360/customer", { customer: data.identity.cust })
          : href(scoped, "/mikes-360/customer");
        return {
          ok: true,
          data: {
            identity: data.identity,
            sales: data.sales,
            ar: data.ar && data.ar.data ? { kpis: data.ar.data.kpis, aging: data.ar.data.aging } : { error: data.ar && data.ar.error },
            orders: data.orders && data.orders.data ? { kpis: data.orders.data.kpis } : { error: data.orders && data.orders.error },
            quotes: data.quotes && data.quotes.data ? { kpis: data.quotes.data.kpis } : { error: data.quotes && data.quotes.error },
            scorecard: data.scorecard && data.scorecard.selected
              ? pick(data.scorecard.selected, ["cust", "name", "score", "rank", "ytd", "lytd", "growthPct", "gp", "invoices"])
              : null,
            brief: data.mikeBrief
              ? {
                  health: data.mikeBrief.health,
                  headline: data.mikeBrief.headline,
                  drivers: data.mikeBrief.drivers,
                  risks: data.mikeBrief.risks,
                  actions: data.mikeBrief.actions,
                }
              : null,
          },
          sources: data.sources && data.sources.length ? data.sources : [source("Customer 360", selectedHref, "assembled tenant dashes")],
          nextSteps: withDefaultSteps(
            (data.mikeBrief && data.mikeBrief.actions
              ? data.mikeBrief.actions.map(function (row: { label: string; href: string }) {
                  return step(row.label, row.href);
                })
              : []) as AskNextStep[],
            [
              step("Open Customer 360", selectedHref),
              step("Customer Scorecard", href(scoped, "/executive-scorecards/customer", data.identity ? { customer: data.identity.cust } : undefined)),
            ]
          ),
        };
      } catch (e: any) {
        return failed(e, "Customer 360 failed");
      }
    },
  },
  {
    name: "get_salesman_360",
    description:
      "Salesman 360 for one rep: identity, YTD/LYTD sales and GP, sales scorecard grade, top customers, margin signals, open orders, outstanding quotes, risks, and recommended actions. Prefer this when the user asks about one salesman or a salesman's book.",
    parameters: schema({
      salesman: { type: "string", description: "Salesman name or code; uses the page-selected sidebar salesman when omitted" },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        denyEmptyAskScope(scoped);
        const data = await loadSalesman360({
          request: scoped.request,
          companyTag: scoped.companyTag,
          tenantScope: scoped.tenantScope,
          year: scoped.year,
          month: scoped.month,
          salesman: scoped.salesman,
          branch: scoped.branch,
          skipNarrative: true,
        });
        const selectedHref = data.identity
          ? href(scoped, "/mikes-360/salesman", { salesman: data.identity.name })
          : href(scoped, "/mikes-360/salesman");
        return {
          ok: true,
          data: {
            identity: data.identity,
            sales: data.sales
              ? pick(data.sales, ["ytd", "lytd", "growthPct", "gp", "gpPct", "invoices", "customers", "avgInvoice", "vsLabel"])
              : null,
            scorecard: data.scorecard
              ? pick(data.scorecard, ["score", "grade", "gradeLabel", "invoices", "vsLabel"])
              : null,
            topCustomers: data.topCustomers && data.topCustomers.data ? data.topCustomers.data.rows : { error: data.topCustomers && data.topCustomers.error },
            orders: data.orders && data.orders.data ? { kpis: data.orders.data.kpis } : { error: data.orders && data.orders.error },
            quotes: data.quotes && data.quotes.data ? { kpis: data.quotes.data.kpis } : { error: data.quotes && data.quotes.error },
            brief: data.mikeBrief
              ? {
                  health: data.mikeBrief.health,
                  headline: data.mikeBrief.headline,
                  drivers: data.mikeBrief.drivers,
                  risks: data.mikeBrief.risks,
                  actions: data.mikeBrief.actions,
                }
              : null,
          },
          sources: data.sources && data.sources.length ? data.sources : [source("Salesman 360", selectedHref, "assembled tenant dashes")],
          nextSteps: withDefaultSteps(
            (data.mikeBrief && data.mikeBrief.actions
              ? data.mikeBrief.actions.map(function (row: { label: string; href: string }) {
                  return step(row.label, row.href);
                })
              : []) as AskNextStep[],
            [
              step("Open Salesman 360", selectedHref),
              step("Sales Scorecard", href(scoped, "/executive-scorecards/sales")),
            ]
          ),
        };
      } catch (e: any) {
        return failed(e, "Salesman 360 failed");
      }
    },
  },
  {
    name: "get_vendor_scorecard",
    description: "Score one vendor (or the top supplier by sales) vs peers: sales, GP%, growth, fill, returns.",
    parameters: schema({
      vendor: { type: "string", description: "Vendor name or number; omit for the top vendor" },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const vendor = scopedVendor(scoped, args);
      const extra = vendor ? { vendor: vendor } : undefined;
      const result = await callGet(getVendorScorecard, scoped, "/api/vendor-scorecard", extra);
      if (!result.ok) return result;
      const d = result.data || {};
      const selectedHref = d.selected && d.selected.vendor
        ? href(scoped, "/executive-scorecards/vendor", { vendor: d.selected.vendor })
        : href(scoped, "/executive-scorecards/vendor");
      return {
        ok: true,
        data: {
          vsLabel: d.vsLabel,
          peers: d.peers,
          selected: d.selected,
          mom: d.mom,
        },
        sources: [source("Vendor Scorecard", selectedHref, "selected supplier vs peers")],
        nextSteps: [
          step("Open this vendor scorecard", selectedHref),
          step("Vendor 360", href(scoped, "/mikes-360/vendor", d.selected && d.selected.vendor ? { vendor: d.selected.vendor } : extra)),
        ],
      };
    },
  },
  {
    name: "get_vendor_360",
    description:
      "Vendor 360 for one supplier: identity, open POs, receipts YTD, late inbound, open AP + aging, vendor scorecard grade, risks, and recommended actions. Prefer this when the user asks about one vendor.",
    parameters: schema({
      vendor: { type: "string", description: "Vendor number or name; uses the page-selected vendor when omitted" },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const vendor = scopedVendor(scoped, args);
      try {
        denyEmptyAskScope(scoped);
        const data = await loadVendor360({
          request: scoped.request,
          companyTag: scoped.companyTag,
          tenantScope: scoped.tenantScope,
          year: scoped.year,
          month: scoped.month,
          salesman: scoped.salesman,
          branch: scoped.branch,
          vendor: vendor,
          skipNarrative: true,
        });
        const selectedHref = data.identity
          ? href(scoped, "/mikes-360/vendor", { vendor: data.identity.vendor })
          : href(scoped, "/mikes-360/vendor");
        const receipt = askVendor360ReceiptPayload(data.purchasing && data.purchasing.data);
        const purchasingKpis =
          data.purchasing && data.purchasing.data && data.purchasing.data.kpis
            ? Object.assign({}, data.purchasing.data.kpis, {
                receiptsYtd: receipt.receiptsYtd,
                receiptsYtdCount: receipt.receiptsYtdCount,
              })
            : { receiptsYtd: null, receiptsYtdCount: null };
        return {
          ok: true,
          data: {
            identity: data.identity,
            sellThrough: data.sellThrough,
            purchasing:
              data.purchasing && data.purchasing.data
                ? {
                    kpis: purchasingKpis,
                    receiptFeedLoaded: receipt.receiptFeedLoaded,
                    feed_loaded: receipt.feed_loaded,
                    receiptFeedMissingTags: receipt.receiptFeedMissingTags,
                    receiptNote: receipt.receiptNote,
                  }
                : {
                    error: data.purchasing && data.purchasing.error,
                    kpis: purchasingKpis,
                    receiptFeedLoaded: receipt.receiptFeedLoaded,
                    feed_loaded: receipt.feed_loaded,
                    receiptFeedMissingTags: receipt.receiptFeedMissingTags,
                    receiptNote: receipt.receiptNote,
                  },
            ap: data.ap && data.ap.data ? { kpis: data.ap.data.kpis, aging: data.ap.data.aging } : { error: data.ap && data.ap.error },
            scorecard: data.scorecard && data.scorecard.selected
              ? pick(data.scorecard.selected, ["vendor", "name", "score", "rank", "ytd", "lytd", "growthPct", "gp", "lines"])
              : null,
            brief: data.mikeBrief
              ? {
                  health: data.mikeBrief.health,
                  headline: data.mikeBrief.headline,
                  drivers: data.mikeBrief.drivers,
                  risks: data.mikeBrief.risks,
                  actions: data.mikeBrief.actions,
                }
              : null,
          },
          sources: data.sources && data.sources.length ? data.sources : [source("Vendor 360", selectedHref, "assembled tenant dashes")],
          nextSteps: withDefaultSteps(
            (data.mikeBrief && data.mikeBrief.actions
              ? data.mikeBrief.actions.map(function (row: { label: string; href: string }) {
                  return step(row.label, row.href);
                })
              : []) as AskNextStep[],
            [
              step("Open Vendor 360", selectedHref),
              step("Vendor Scorecard", href(scoped, "/executive-scorecards/vendor", data.identity ? { vendor: data.identity.vendor } : undefined)),
            ]
          ),
        };
      } catch (e: any) {
        return failed(e, "Vendor 360 failed");
      }
    },
  },
  {
    name: "get_product_360",
    description:
      "Product/SKU 360 for one item: identity, YTD/LYTD sales and GP, inventory value, GMROI/turns, shorts, returns, open orders, risks, and recommended actions. Prefer this when the user asks about one product or SKU.",
    parameters: schema({
      product: { type: "string", description: "Product/SKU number; uses the page-selected product when omitted" },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const sku = scopedProductFilter(scoped, args);
      try {
        const data = await loadProduct360({
          request: scoped.request,
          companyTag: scoped.companyTag,
          tenantScope: scoped.tenantScope,
          year: scoped.year,
          month: scoped.month,
          salesman: scoped.salesman,
          branch: scoped.branch,
          productLine: scoped.productLine,
          priceGroup: scoped.priceGroup,
          product: sku.product,
          productTenant: sku.productTenant,
          skipNarrative: true,
        });
        const hrefProduct =
          askProductHrefParam(scoped) ||
          (data.identity
            ? tenantQualifiedSku({ tenant: askTenantParam(scoped) || sku.productTenant }, data.identity.product)
            : undefined);
        const selectedHref = hrefProduct
          ? href(scoped, "/mikes-360/product", { product: hrefProduct })
          : href(scoped, "/mikes-360/product");
        return {
          ok: true,
          data: {
            identity: data.identity,
            sales: data.sales
              ? pick(data.sales, ["ytd", "lytd", "growthPct", "gp", "gpPct", "units", "invoices", "customers", "vsLabel"])
              : null,
            inventory: data.inventory && data.inventory.data ? { kpis: data.inventory.data.kpis } : { error: data.inventory && data.inventory.error },
            orders: data.orders && data.orders.data ? { kpis: data.orders.data.kpis } : { error: data.orders && data.orders.error },
            returns: data.returns && data.returns.data ? { kpis: data.returns.data.kpis } : { error: data.returns && data.returns.error },
            brief: data.mikeBrief
              ? {
                  health: data.mikeBrief.health,
                  headline: data.mikeBrief.headline,
                  drivers: data.mikeBrief.drivers,
                  risks: data.mikeBrief.risks,
                  actions: data.mikeBrief.actions,
                }
              : null,
          },
          sources: data.sources && data.sources.length ? data.sources : [source("Product 360", selectedHref, "assembled tenant dashes")],
          nextSteps: withDefaultSteps(
            (data.mikeBrief && data.mikeBrief.actions
              ? data.mikeBrief.actions
                  .filter(function (row: { label: string; href: string }) {
                    return String(row && row.href ? row.href : "").trim();
                  })
                  .map(function (row: { label: string; href: string }) {
                    return step(row.label, row.href);
                  })
              : []) as AskNextStep[],
            [
              step("Open Product 360", selectedHref),
              step("Inventory Overview", href(scoped, "/inventory-dash/overview", hrefProduct ? { prod: hrefProduct } : undefined)),
            ]
          ),
        };
      } catch (e: any) {
        return failed(e, "Product 360 failed");
      }
    },
  },
  {
    name: "get_product_line_360",
    description:
      "Product Line 360 for one PROD.LINE: identity, YTD/LYTD sales and GP, top SKUs, top customers, margin drops, inventory value, GMROI/turns, shorts, and returns. Prefer this when the user asks about one product line.",
    parameters: schema({
      productLine: { type: "string", description: "Product line name; uses the page-selected sidebar Product Line when omitted" },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const productLine = scopedProductLine(scoped, args);
      try {
        denyEmptyAskScope(scoped);
        const data = await loadProductLine360({
          request: scoped.request,
          companyTag: scoped.companyTag,
          tenantScope: scoped.tenantScope,
          year: scoped.year,
          month: scoped.month,
          salesman: scoped.salesman,
          branch: scoped.branch,
          productLine: productLine,
          priceGroup: scoped.priceGroup || "all",
          skipNarrative: true,
        });
        const selectedHref = data.identity
          ? href(scoped, "/mikes-360/product-line", { productLine: data.identity.name })
          : href(scoped, "/mikes-360/product-line");
        return {
          ok: true,
          data: {
            identity: data.identity,
            sales: data.sales
              ? pick(data.sales, ["ytd", "lytd", "growthPct", "gp", "gpPct", "invoices", "skus", "customers", "vsLabel"])
              : null,
            products: data.products && data.products.data ? data.products.data.rows : { error: data.products && data.products.error },
            inventory: data.inventory && data.inventory.data ? { kpis: data.inventory.data.kpis } : { error: data.inventory && data.inventory.error },
            gmroi: data.gmroi && data.gmroi.data ? { kpis: data.gmroi.data.kpis } : { error: data.gmroi && data.gmroi.error },
            shorts: data.shorts && data.shorts.data ? { kpis: data.shorts.data.kpis } : { error: data.shorts && data.shorts.error },
            brief: data.mikeBrief
              ? {
                  health: data.mikeBrief.health,
                  headline: data.mikeBrief.headline,
                  drivers: data.mikeBrief.drivers,
                  risks: data.mikeBrief.risks,
                  actions: data.mikeBrief.actions,
                }
              : null,
          },
          sources: data.sources && data.sources.length ? data.sources : [source("Product Line 360", selectedHref, "assembled tenant dashes")],
          nextSteps: withDefaultSteps(
            (data.mikeBrief && data.mikeBrief.actions
              ? data.mikeBrief.actions.map(function (row: { label: string; href: string }) {
                  return step(row.label, row.href);
                })
              : []) as AskNextStep[],
            [
              step("Open Product Line 360", selectedHref),
              step("Top products", href(scoped, "/invoice-dash/top-products", productLine ? { productLine: productLine } : undefined)),
            ]
          ),
        };
      } catch (e: any) {
        return failed(e, "Product Line 360 failed");
      }
    },
  },
  {
    name: "run_what_if",
    description:
      "Restate invoice, open-order, returns, GL, AR, AP, inventory, operations, or purchasing dollars for a plain-English what-if, such as GP 5 points higher, collect 10% of outstanding receivables, replenish the top 20 shortages, or reduce open purchase orders by 20%. Quote data.sentence. Do not invent the impact.",
    parameters: schema({
      question: { type: "string", description: "The user's what-if, in their words" },
      kind: {
        type: "string",
        description:
          "gp-points, gp-target, sales-pct, price-pct, cost-pct, volume-pct, open-order oo-clear-older, oo-cancel-bo, oo-ship-shippable, oo-lose-largest, oo-prioritize-margin, oo-warehouse-capacity, oo-supplier-delay, quote-convert, returns ret-pct, ret-top-products, ret-cap-rate, ret-company-avg, ret-worst-branch, GL gl-sales-pct, gl-opex-pct, gl-gm-points, gl-top-opex, gl-payroll-pct, gl-cogs-pct, gl-rev-gm, gl-dso-days, gl-ar-amt, gl-inv-pct, gl-dpo-days, gl-debt-amt, gl-capex-amt, gl-op-profit-amt, AR ar-collect-pct, ar-overdue-pct, ar-top-overdue, ar-largest-pct, ar-overdue-share, ar-ontime-pct, ar-days-faster, AP ap-pay-pct, ap-overdue-pay, ap-dpo-days, ap-dpo-target, ap-discount-capture, ap-discount-pct, inventory inv-short-top, inv-short-pct, inv-buy-amt, inv-receive-po, inv-value-pct, inv-gmroi-target, inv-gm-points, inv-demand-pct, operations ops-fill-target, ops-bo-pct, ops-bo-older, ops-bo-top, ops-writer-pct, ops-cycle-delay, ops-whse-ex, ops-fill-stock, or purchasing po-open-pct, po-older, po-commit-amt, po-top-price, po-delay-days, po-activity-pct, po-receive-pct, po-no-promise",
      },
      amount: { type: "number", description: "Points, target GP%, or percent change" },
      hold: { type: "string", description: "cost holds product cost and moves selling price. sales holds merchandise sales." },
    }),
    run: async function (ctx, args) {
      const scenario = scenarioFromToolArgs(args as Record<string, unknown>, String(ctx.question || ""));
      if (!scenario) {
        return { ok: false, error: "Say what should change, such as gross profit 5 points higher." };
      }
      const code = encodeWhatIf(scenario);
      const result = await callGet(getWhatIfSummary, ctx, "/api/what-if/summary", { whatIf: code });
      if (!result.ok) return result;
      const data = result.data || {};
      const ordersRoot = whatIfAllowed(ctx) ? "/what-if/open-orders" : "/open-order-dash";
      const orders = href(ctx, ordersRoot + "/orders", { whatIf: code });
      if (String(scenario.kind).indexOf("ar-") === 0) {
        const dest = destForArQuestion(scenario) || "/what-if/ar/open";
        const open = href(ctx, whatIfAllowed(ctx) ? "/what-if/ar/open" : "/ar-ap-dash/open", { whatIf: code });
        const paid = href(ctx, whatIfAllowed(ctx) ? "/what-if/ar/paid" : "/ar-ap-dash/paid", { whatIf: code });
        const landing = dest.indexOf("/paid") >= 0 ? paid : open;
        const landingLabel = dest.indexOf("/paid") >= 0 ? "AR Paid Invoices" : "AR Open Invoices";
        return {
          ok: true,
          data: {
            sentence: data.sentence,
            label: data.label,
            assumption: data.assumption,
          },
          sources: [source(landingLabel, landing, "what-if AR")],
          nextSteps: [step(landingLabel, landing), step("AR Open Invoices", open), step("AR Paid Invoices", paid)],
        };
      }
      if (String(scenario.kind).indexOf("ap-") === 0) {
        const dest = destForApQuestion(scenario) || "/what-if/ap/open";
        const open = href(ctx, whatIfAllowed(ctx) ? "/what-if/ap/open" : "/ar-ap-dash/ap-open", { whatIf: code });
        const payments = href(ctx, whatIfAllowed(ctx) ? "/what-if/ap/payments" : "/ar-ap-dash/ap-payments", { whatIf: code });
        const landing =
          dest.indexOf("/payments") >= 0
            ? payments
            : open;
        const landingLabel = dest.indexOf("/payments") >= 0 ? "AP Payments" : "AP Open Invoices";
        return {
          ok: true,
          data: {
            sentence: data.sentence,
            label: data.label,
            assumption: data.assumption,
          },
          sources: [source(landingLabel, landing, "what-if AP")],
          nextSteps: [step(landingLabel, landing), step("AP Open Invoices", open), step("AP Payments", payments)],
        };
      }
      if (String(scenario.kind).indexOf("gl-") === 0) {
        const glRoot = whatIfAllowed(ctx) ? "/what-if/gl" : "/gl-dash";
        const dest = destForGlQuestion(scenario) || glRoot + "/overview";
        const destPath = dest.replace("/what-if/gl", glRoot);
        const overview = href(ctx, glRoot + "/overview", { whatIf: code });
        const pl = href(ctx, glRoot + "/statements/pl", { whatIf: code });
        const bs = href(ctx, glRoot + "/statements/bs", { whatIf: code });
        const cashFlow = href(ctx, glRoot + "/cash-flow", { whatIf: code });
        const ratios = href(ctx, glRoot + "/ratios", { whatIf: code });
        const landing = href(ctx, destPath, { whatIf: code });
        const landingLabel =
          destPath.indexOf("/statements/pl") >= 0
            ? "P&L"
            : destPath.indexOf("/statements/bs") >= 0
              ? "Balance Sheet"
              : destPath.indexOf("/ratios") >= 0
                ? "Financial Ratios"
                : "GL Overview";
        return {
          ok: true,
          data: {
            sentence: data.sentence,
            label: data.label,
            assumption: data.assumption,
          },
          sources: [source(landingLabel, landing, "what-if GL")],
          nextSteps: [step(landingLabel, landing), step("GL Overview", overview), step("P&L", pl), step("Balance Sheet", bs), step("Cash Flow", cashFlow), step("Financial Ratios", ratios)],
        };
      }
      if (String(scenario.kind).indexOf("po-") === 0) {
        const dest = destForPurchasingQuestion(scenario) || "/what-if/purchasing/overview";
        const poRoot = whatIfAllowed(ctx) ? "/what-if/purchasing" : "/purchasing-dash";
        const destPath = dest.replace("/what-if/purchasing", poRoot);
        const overview = href(ctx, poRoot + "/overview", { whatIf: code });
        const openPos = href(ctx, poRoot + "/open-pos", { whatIf: code });
        const receipts = href(ctx, poRoot + "/receipts", { whatIf: code });
        const vendors = href(ctx, poRoot + "/vendors", { whatIf: code });
        const lateInbound = href(ctx, poRoot + "/late-inbound", { whatIf: code });
        const landing = href(ctx, destPath, { whatIf: code });
        const landingLabel =
          destPath.indexOf("/open-pos") >= 0
            ? "Open POs"
            : destPath.indexOf("/vendors") >= 0
              ? "Vendors"
              : destPath.indexOf("/late-inbound") >= 0
                ? "Late Inbound"
                : destPath.indexOf("/receipts") >= 0
                  ? "Receipts"
                  : "Purchasing Overview";
        return {
          ok: true,
          data: {
            sentence: data.sentence,
            label: data.label,
            assumption: data.assumption,
          },
          sources: [source(landingLabel, landing, "what-if purchasing")],
          nextSteps: [
            step(landingLabel, landing),
            step("Purchasing Overview", overview),
            step("Open POs", openPos),
            step("Receipts", receipts),
            step("Vendors", vendors),
            step("Late Inbound", lateInbound),
          ],
        };
      }
      if (String(scenario.kind).indexOf("ops-") === 0) {
        const dest = destForOperationsQuestion(scenario) || "/what-if/operations/overview";
        const opsRoot = whatIfAllowed(ctx) ? "/what-if/operations" : "/operations-dash";
        const destPath = dest.replace("/what-if/operations", opsRoot);
        const overview = href(ctx, opsRoot + "/overview", { whatIf: code });
        const backorders = href(ctx, opsRoot + "/backorders", { whatIf: code });
        const writers = href(ctx, opsRoot + "/writers", { whatIf: code });
        const cycleTimes = href(ctx, opsRoot + "/cycle-times", { whatIf: code });
        const warehouse = href(ctx, opsRoot + "/warehouse", { whatIf: code });
        const landing = href(ctx, destPath, { whatIf: code });
        const landingLabel =
          destPath.indexOf("/backorders") >= 0
            ? "Backorders"
            : destPath.indexOf("/writers") >= 0
              ? "Writers"
              : destPath.indexOf("/cycle-times") >= 0
                ? "Cycle Times"
                : destPath.indexOf("/warehouse") >= 0
                  ? "Warehouse"
                  : "Fill & Rates";
        return {
          ok: true,
          data: {
            sentence: data.sentence,
            label: data.label,
            assumption: data.assumption,
          },
          sources: [source(landingLabel, landing, "what-if operations")],
          nextSteps: [
            step(landingLabel, landing),
            step("Fill & Rates", overview),
            step("Backorders", backorders),
            step("Writers", writers),
            step("Cycle Times", cycleTimes),
            step("Warehouse", warehouse),
          ],
        };
      }
      if (String(scenario.kind).indexOf("inv-") === 0) {
        const dest = destForInventoryQuestion(scenario) || "/what-if/inventory/overview";
        const invRoot = whatIfAllowed(ctx) ? "/what-if/inventory" : "/inventory-dash";
        const destPath = dest.replace("/what-if/inventory", invRoot);
        const overview = href(ctx, invRoot + "/overview", { whatIf: code });
        const value = href(ctx, invRoot + "/value", { whatIf: code });
        const gmroi = href(ctx, invRoot + "/gmroi", { whatIf: code });
        const shorts = href(ctx, invRoot + "/shorts", { whatIf: code });
        const landing = href(ctx, destPath, { whatIf: code });
        const landingLabel =
          destPath.indexOf("/shorts") >= 0
            ? "Inventory Shorts"
            : destPath.indexOf("/value") >= 0
              ? "Inventory Value"
              : destPath.indexOf("/gmroi") >= 0
                ? "GMROI / Turns"
                : "Inventory Overview";
        return {
          ok: true,
          data: {
            sentence: data.sentence,
            label: data.label,
            assumption: data.assumption,
          },
          sources: [source(landingLabel, landing, "what-if inventory")],
          nextSteps: [step(landingLabel, landing), step("Inventory Overview", overview), step("Value", value), step("GMROI / Turns", gmroi), step("Inventory Shorts", shorts)],
        };
      }
      if (String(scenario.kind).indexOf("ret-") === 0) {
        const returnsRoot = whatIfAllowed(ctx) ? "/what-if/returns" : "/returns-dash";
        const overview = href(ctx, returnsRoot + "/overview", { whatIf: code });
        const customers = href(ctx, returnsRoot + "/customers", { whatIf: code });
        const products = href(ctx, returnsRoot + "/products", { whatIf: code });
        return {
          ok: true,
          data: {
            sentence: data.sentence,
            label: data.label,
            assumption: data.assumption,
          },
          sources: [source("Returns overview", overview, "return $")],
          nextSteps: [step("Returns Overview", overview), step("Customers", customers), step("Products", products)],
        };
      }
      if (String(scenario.kind).indexOf("oo-") === 0 || scenario.kind === "quote-convert") {
        const quotes = href(ctx, ordersRoot + "/quotes", { whatIf: code });
        const backorders = href(ctx, ordersRoot + "/backorders", { whatIf: code });
        const customers = href(ctx, ordersRoot + "/customer-breakdown", { whatIf: code });
        return {
          ok: true,
          data: {
            sentence: data.sentence,
            label: data.label,
            assumption: data.assumption,
          },
          sources:
            scenario.kind === "quote-convert"
              ? [source("Quotes", quotes, "quoted $")]
              : [source("Open Orders", orders, "open SO $")],
          nextSteps:
            scenario.kind === "quote-convert"
              ? [step("Quotes", quotes), step("Customer Breakdown", customers)]
              : [step("Open Orders", orders), step("Backorder Report", backorders)],
        };
      }
      const root = whatIfAllowed(ctx) ? "/what-if/invoice" : "/invoice-dash";
      const overview = href(ctx, root + "/overview", { whatIf: code });
      const margin = href(ctx, root + "/margin", { whatIf: code });
      const trends = href(ctx, root + "/trends", { whatIf: code });
      return {
        ok: true,
        data: {
          sentence: data.sentence,
          label: data.label,
          assumption: data.assumption,
          window: data.window,
          ytd: data.ytd,
        },
        sources: [
          source("Invoice overview", overview, "merchandise sales"),
          source("Margin report", margin, "gross profit"),
          source("Open Orders", orders, "open SO $"),
        ],
        nextSteps: [
          step("Open the what-if dashboard", overview),
          step("Margin report", margin),
          step("Open Orders", orders),
          step("Trends", trends),
        ],
      };
    },
  },
  {
    name: "get_invoice_kpis",
    description: "Invoice Dash KPIs: merchandise $, invoice count, GP%, active customers, and YoY for the sidebar window.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const result = await callGet(getInvoiceKpis, scoped, "/api/kpis");
      if (!result.ok) return result;
      const d = result.data || {};
      return {
        ok: true,
        data: pick(d, [
          "totalRevenue",
          "invoiceCount",
          "avgInvoiceValue",
          "activeCustomers",
          "grossProfitPct",
          "revenueTrend",
          "currentRevenue",
          "previousRevenue",
          "compareYear",
          "currentPeriod",
          "previousPeriod",
        ]),
        sources: [
          source("Invoice Overview", href(scoped, "/invoice-dash/overview"), "merchandise $ / GP% / invoices"),
          source("Invoice Variance", href(scoped, "/invoice-dash/variance"), "MoM / YoY by salesman and customer"),
          source("Invoice Detail", href(scoped, "/invoice-dash/detail"), "invoice lines"),
        ],
        nextSteps: [
          step("Open Invoice Overview", href(scoped, "/invoice-dash/overview")),
          step("Invoice Variance", href(scoped, "/invoice-dash/variance")),
          step(
            askProductHrefParam(scoped) ? "Margin Report for this SKU" : "Margin Report",
            href(scoped, "/invoice-dash/margin", askProductHrefExtra(scoped))
          ),
          step("Invoice Freight", href(scoped, "/invoice-dash/freight")),
          step("Invoice Margin Leak", href(scoped, "/invoice-dash/margin-leak")),
        ],
      };
    },
  },
  {
    name: "get_purchasing_overview",
    description: "Open PO count and $, YTD ordered/received, overdue inbound, and top vendors.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        const q = withScopedTenantTags(parsePurchasingQuery(askRequest(scoped, "/api/purchasing/overview")), askTenantOpts(scoped));
        const data = await loadPurchasingOverview(q);
        const receipt = askPurchasingReceiptPayload(data);
        return {
          ok: true,
          data: {
            window: data.windows,
            vsLabel: data.vsLabel,
            kpiLabel: data.kpiLabel,
            kpis: Object.assign({}, data.kpis, { receivedValueYtd: receipt.receivedValueYtd }),
            topVendors: firstN(data.topVendors, 8),
            needsAttention: firstN(data.needsAttention, 6),
            receiptFeedLoaded: receipt.receiptFeedLoaded,
            feed_loaded: receipt.feed_loaded,
            receiptFeedMissingTags: receipt.receiptFeedMissingTags,
            receiptNote: receipt.receiptNote,
          },
          sources: [
            source("Purchasing Overview", href(scoped, "/purchasing-dash/overview"), "open PO $ / YTD ordered"),
            source("Open POs", href(scoped, "/purchasing-dash/open-pos"), "open purchase orders"),
          ],
          nextSteps: withDefaultSteps(stepsFromRows(scoped, data.needsAttention, 2), [
            step("Open Purchasing Overview", href(scoped, "/purchasing-dash/overview")),
            step("Late inbound", href(scoped, "/purchasing-dash/late-inbound")),
          ]),
        };
      } catch (e: any) {
        return failed(e, "Purchasing overview failed");
      }
    },
  },
  {
    name: "get_returns_overview",
    description: "Return $ / qty / GP, percent of sales, and top return customers and products for the window.",
    parameters: schema({
      customer: { type: "string", description: "Optional customer number or name" },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        const customer = scopedCustomer(scoped, args);
        const extra = customer ? { customer: customer } : undefined;
        const q = withScopedTenantTags(
          parseReturnsQuery(askRequest(scoped, "/api/returns/overview", extra), scoped.salesmanScope),
          askTenantOpts(scoped)
        );
        const data = await loadReturnsOverview(q);
        return {
          ok: true,
          data: {
            window: data.windows,
            kpis: data.kpis,
            topCustomers: firstN(data.topCustomers, 8),
            topProducts: firstN(data.topProducts, 8),
            needsAttention: firstN(data.needsAttention, 6),
          },
          sources: [
            source(
              "Returns Overview",
              href(scoped, "/returns-dash/overview", extra),
              "return $ / % of sales"
            ),
            source(
              "Return Customers",
              href(scoped, "/returns-dash/customers", extra),
              "top return accounts"
            ),
          ],
          nextSteps: withDefaultSteps(stepsFromRows(scoped, data.needsAttention, 2), [
            step("Open Returns Overview", href(scoped, "/returns-dash/overview", extra)),
            step("Return customers", href(scoped, "/returns-dash/customers", extra)),
          ]),
        };
      } catch (e: any) {
        return failed(e, "Returns overview failed");
      }
    },
  },
  {
    name: "get_inventory_overview",
    description: "As-of inventory value, on-hand qty, product count, and highest-value SKUs.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        const q = withScopedTenantTags(parseInventoryQuery(askRequest(scoped, "/api/inventory/overview")), askTenantOpts(scoped));
        const bundle = await loadInventoryBundle(scoped.companyTag, askTenantOpts(scoped));
        const data = buildOverview(bundle, q);
        return {
          ok: true,
          data: {
            asOf: data.asOf,
            kpis: data.kpis,
            topValue: firstN(data.topValue, 8),
            cover: data.cover,
          },
          sources: [
            source("Inventory Overview", href(scoped, "/inventory-dash/overview"), "as-of inventory value"),
            source("Inventory Shorts", href(scoped, "/inventory-dash/shorts"), "at-risk SKUs"),
          ],
          nextSteps: [
            step("Open Inventory Overview", href(scoped, "/inventory-dash/overview")),
            step("GMROI / turns", href(scoped, "/inventory-dash/gmroi")),
          ],
        };
      } catch (e: any) {
        return failed(e, "Inventory overview failed");
      }
    },
  },
  {
    name: "get_operations_overview",
    description: "Fill rate, backorder rate, and average open-order age for the invoice/ops window.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        const q = withScopedTenantTags(
          parseOpsQuery(askRequest(scoped, "/api/ops/overview"), scoped.salesmanScope),
          askTenantOpts(scoped)
        );
        const data = await loadOpsOverview(q);
        return {
          ok: true,
          data: {
            kpiLabel: data.kpiLabel,
            vsLabel: data.vsLabel,
            kpis: data.kpis,
          },
          sources: [source("Operations Overview", href(scoped, "/operations-dash/overview"), "fill rate / backorder rate")],
          nextSteps: [
            step("Open Operations Overview", href(scoped, "/operations-dash/overview")),
            step("Backorders", href(scoped, "/operations-dash/backorders")),
          ],
        };
      } catch (e: any) {
        return failed(e, "Operations overview failed");
      }
    },
  },
  {
    name: "get_open_orders_summary",
    description: "Open sales-order $ / count / GP and quote $ / conversion / expired share.",
    parameters: schema({
      customer: { type: "string", description: "Optional customer number or name" },
      product: PRODUCT_ARG,
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const customer = scopedCustomer(scoped, args);
      const customerExtra = customer ? { customer: customer } : undefined;
      const ordersQueryExtra = askProductQueryExtra(scoped, customerExtra);
      const ordersHrefExtra = askProductHrefExtra(scoped, customerExtra);
      const [orders, quotes] = await Promise.all([
        callGet(getOpenOrders, scoped, "/api/open-orders", ordersQueryExtra),
        callGet(getQuotes, scoped, "/api/quotes", customerExtra),
      ]);
      if (!orders.ok && !quotes.ok) {
        return failed(orders.error || quotes.error, "Open orders and quotes failed");
      }
      const sources: AskSource[] = [];
      const nextSteps: AskNextStep[] = [];
      if (orders.ok) {
        sources.push(source("Open Orders", href(scoped, "/open-order-dash/orders", ordersHrefExtra), "open SO $ / aging"));
        nextSteps.push(step("Open Orders", href(scoped, "/open-order-dash/orders", ordersHrefExtra)));
      }
      if (quotes.ok) {
        sources.push(source("Quotes", href(scoped, "/open-order-dash/quotes", customerExtra), "quote $ / conversion / expired"));
        nextSteps.push(
          step(
            "Quotes expiring in 14 days",
            href(scoped, "/open-order-dash/quotes", Object.assign({ expireDays: "14" }, customerExtra || {}))
          )
        );
      }
      return {
        ok: true,
        data: {
          orders: orders.ok
            ? {
                kpis: orders.data && orders.data.kpis,
                status: firstN(orders.data && orders.data.status, 8),
                aging: firstN(orders.data && orders.data.aging, 8),
              }
            : { error: orders.error },
          quotes: quotes.ok
            ? { kpis: quotes.data && quotes.data.kpis }
            : { error: quotes.error },
        },
        sources: sources,
        nextSteps: nextSteps.slice(0, 3),
      };
    },
  },
  {
    name: "get_ar_ap_summary",
    description: "Open AR and AP balances, overdue $ / count, and top overdue customers or vendors.",
    parameters: schema({
      customer: { type: "string", description: "Optional customer number or name for AR" },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const customer = scopedCustomer(scoped, args);
      const arExtra = customer ? { customer: customer } : undefined;
      const [ar, ap] = await Promise.all([
        callGet(getArOpen, scoped, "/api/ar/open", arExtra),
        callGet(getApOpen, scoped, "/api/ap/open"),
      ]);
      if (!ar.ok && !ap.ok) return failed(ar.error || ap.error, "AR/AP failed");
      const sources: AskSource[] = [];
      const nextSteps: AskNextStep[] = [];
      if (ar.ok) {
        sources.push(source("AR Open", href(scoped, "/ar-ap-dash/open", arExtra), "open AR / overdue"));
        nextSteps.push(
          step("Work AR overdue", href(scoped, "/ar-ap-dash/open", Object.assign({ overdue: "1" }, arExtra || {})))
        );
      }
      if (ap.ok) {
        sources.push(source("AP Open", href(scoped, "/ar-ap-dash/ap-open"), "open AP / overdue"));
        nextSteps.push(step("Review AP overdue", href(scoped, "/ar-ap-dash/ap-open", { overdue: "1" })));
      }
      return {
        ok: true,
        data: {
          ar: ar.ok
            ? { kpis: ar.data && ar.data.kpis, overdue: firstN(ar.data && ar.data.overdue, 8) }
            : { error: ar.error },
          ap: ap.ok
            ? { kpis: ap.data && ap.data.kpis, overdue: firstN(ap.data && ap.data.overdue, 8) }
            : { error: ap.error },
        },
        sources: sources,
        nextSteps: nextSteps.slice(0, 3),
      };
    },
  },
  {
    name: "get_gl_overview",
    description: "GL as-of product sales YTD, gross margin %, quick ratio, and top group balances vs prior year. Months after as-of are Budget / Future and stay out of actual KPIs, YTD, and variance.",
    parameters: schema(),
    run: async function (ctx, args) {
      const denied = refuseGl(ctx);
      if (denied) return denied;
      const scoped = withFilters(ctx, args);
      const result = await callGet(getGlOverview, scoped, "/api/gl/overview");
      if (!result.ok) return result;
      const d = result.data || {};
      const futureMonths = (d.futureSeries || []).map(function (row: any) {
        return row.month || row.key;
      });
      return {
        ok: true,
        data: {
          kpis: d.kpis,
          compare: firstN(d.compare, 8),
          futureMonths: futureMonths,
          futureNote: d.futureNote || "",
          alignmentBanner: d.alignmentBanner || null,
        },
        sources: [
          source("GL Overview", href(scoped, "/gl-dash/overview"), "product sales YTD / GM% / quick ratio"),
          source("Financial Ratios", href(scoped, "/gl-dash/ratios"), "liquidity and cash-cycle ratios"),
        ],
        nextSteps: [
          step("Open GL Overview", href(scoped, "/gl-dash/overview")),
          step("Financial Ratios", href(scoped, "/gl-dash/ratios")),
        ],
      };
    },
  },
  {
    name: "get_invoice_margin",
    description: "Invoice Margin Report: YTD/MTD GP$, GP%, top/bottom customers and products, and the largest margin drops vs last year.",
    parameters: schema({
      product: PRODUCT_ARG,
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const queryExtra = askProductQueryExtra(scoped);
      const hrefExtra = askProductHrefExtra(scoped);
      const result = await callGet(getInvoiceMargin, scoped, "/api/invoice/margin", queryExtra);
      if (!result.ok) return result;
      const d = result.data || {};
      const drops = firstN(d.needsAttention, 8).map(function (row: any) {
        return pick(row, ["kind", "key", "name", "sales", "margin", "marginLy", "marginPct", "drop"]);
      });
      return {
        ok: true,
        data: {
          vsLabel: d.vsLabel,
          ytdStart: d.ytdStart,
          ytdEnd: d.ytdEnd,
          salesYtd: d.salesYtd,
          salesLytd: d.salesLytd,
          marginYtd: d.marginYtd,
          marginLytd: d.marginLytd,
          marginPctYtd: d.marginPctYtd,
          marginPctLytd: d.marginPctLytd,
          salesMtd: d.salesMtd,
          marginMtd: d.marginMtd,
          marginPctMtd: d.marginPctMtd,
          topCustomers: firstN(d.topCustomers, 5),
          bottomCustomers: firstN(d.bottomCustomers, 5),
          topProducts: firstN(d.topProducts, 5),
          bottomProducts: firstN(d.bottomProducts, 5),
          largestDrops: drops,
        },
        sources: [source("Margin Report", href(scoped, "/invoice-dash/margin", hrefExtra), "YTD/MTD GP$ and GP%")],
        nextSteps: [
          step("Open Margin Report", href(scoped, "/invoice-dash/margin", hrefExtra)),
          step("Invoice Freight", href(scoped, "/invoice-dash/freight")),
          step("Invoice Margin Leak", href(scoped, "/invoice-dash/margin-leak")),
          step("Invoice Overview", href(scoped, "/invoice-dash/overview")),
        ],
      };
    },
  },
  {
    name: "get_invoice_freight",
    description:
      "Invoice Freight: under-recovered freight eating GP, ranked invoice and customer eaters, and house freight billed / cost / GP$ / GP pts versus the prior window.",
    parameters: schema({
      compare: { type: "string", description: "mom or yoy. Defaults to mom." },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const compare = String(args.compare || "mom").trim().toLowerCase() === "yoy" ? "yoy" : "mom";
      const result = await callGet(getInvoiceFreight, scoped, "/api/invoice/freight", { compare: compare });
      if (!result.ok) return result;
      const d = result.data || {};
      return {
        ok: true,
        data: {
          compare: d.compare,
          windows: d.windows,
          house: d.house,
          eaters: firstN(d.eaters, 8).map(function (row: any) {
            return pick(row, ["invoice", "name", "cust", "shipVia", "freightBilled", "freightCost", "damage", "gp", "sales"]);
          }),
          customers: firstN(d.customers, 8).map(function (row: any) {
            return pick(row, ["cust", "name", "invoices", "freightBilled", "freightCost", "damage", "gp", "sales"]);
          }),
          shipVia: firstN(d.shipVia, 6).map(function (row: any) {
            return pick(row, ["shipVia", "invoices", "freightBilled", "freightCost", "damage"]);
          }),
        },
        sources: [source("Invoice Freight", href(scoped, "/invoice-dash/freight"), "freight eaters / house GP-by-freight")],
        nextSteps: [
          step("Open Invoice Freight", href(scoped, "/invoice-dash/freight")),
          step("Customer freight eaters", href(scoped, "/invoice-dash/freight", { view: "customers" })),
          step("House GP by freight", href(scoped, "/invoice-dash/freight", { view: "house" })),
          step("Invoice Margin Leak", href(scoped, "/invoice-dash/margin-leak")),
        ],
      };
    },
  },
  {
    name: "get_invoice_margin_leak",
    description:
      "Invoice Margin Leak: dollars lost to freight under-recovery, header misc credits, and GP$ shortfall versus house merchandise GP%. Ranked invoices and customers, plus house MoM/YoY.",
    parameters: schema({
      compare: { type: "string", description: "mom or yoy. Defaults to mom." },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const compare = String(args.compare || "mom").trim().toLowerCase() === "yoy" ? "yoy" : "mom";
      const result = await callGet(getInvoiceMarginLeak, scoped, "/api/invoice/margin-leak", { compare: compare });
      if (!result.ok) return result;
      const d = result.data || {};
      return {
        ok: true,
        data: {
          compare: d.compare,
          windows: d.windows,
          formulas: d.formulas,
          house: d.house,
          invoices: firstN(d.invoices, 8).map(function (row: any) {
            return pick(row, [
              "invoice",
              "name",
              "cust",
              "freightLeak",
              "discountLeak",
              "costLeak",
              "totalDamage",
              "gp",
              "sales",
            ]);
          }),
          customers: firstN(d.customers, 8).map(function (row: any) {
            return pick(row, [
              "cust",
              "name",
              "invoices",
              "freightLeak",
              "discountLeak",
              "costLeak",
              "totalDamage",
              "gp",
              "sales",
            ]);
          }),
        },
        sources: [
          source("Invoice Margin Leak", href(scoped, "/invoice-dash/margin-leak"), "freight / discount / cost damage"),
        ],
        nextSteps: [
          step("Open Invoice Margin Leak", href(scoped, "/invoice-dash/margin-leak")),
          step("Customer leaks", href(scoped, "/invoice-dash/margin-leak", { view: "customers" })),
          step("House rollup", href(scoped, "/invoice-dash/margin-leak", { view: "house" })),
          step("Invoice Freight", href(scoped, "/invoice-dash/freight")),
        ],
      };
    },
  },
  {
    name: "get_kpi_why_down",
    description:
      "Why is this down?: for invoice $ KPIs, house merchandise current vs prior plus ranked customers, product lines, invoices, and salesmen. For sales score / sales grade chips, explain the pts / grade delta (not invoice $ up). Fail-soft when the mix is sparse.",
    parameters: schema({
      compare: { type: "string", description: "mom or yoy. Defaults to mom." },
      customer: { type: "string", description: "Optional customer number to scope drivers." },
      salesman: { type: "string", description: "Optional salesman to scope drivers." },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        const input = whyDownLoadInputFromContext(scoped.companyTag, {
          year: scoped.year,
          month: scoped.month,
          salesman: scoped.salesman,
          branch: scoped.branch,
          productLine: scoped.productLine,
          priceGroup: scoped.priceGroup,
          customer: scoped.customer,
          whyDownContext: scoped.whyDownContext as any,
          salesmanScope: scoped.salesmanScope,
          tenantScope: scoped.tenantScope,
        }, scoped.salesmanScope);
        if (args.compare != null) input.compare = parseWhyDownCompare(args.compare);
        let data = await loadWhyDownDrivers(input);
        const whyCtx = (scoped.whyDownContext || null) as any;
        if (isScorecardWhyDownMetric(input.metric || (whyCtx && whyCtx.metric))) {
          const scorecard = await callGet(getSalesScorecard, scoped, "/api/sales-scorecard");
          data = applyScorecardWhyDownHouse(data, scorecard.ok ? scorecard.data : null, whyCtx);
        }
        const overlayOn = await sessionDemoEnabled();
        const shown = overlayOn ? overlayWhyDownAskPayload(data) : data;
        const scorecardMetric = isScorecardWhyDownMetric(shown.metric);
        return {
          ok: true,
          data: shown,
          sources: scorecardMetric
            ? [
                source("Sales Scorecard", visibleHref(scoped, "/executive-scorecards/sales", undefined, overlayOn), "MoM pts / grade"),
                source("Invoice Variance", visibleHref(scoped, "/invoice-dash/variance", { compare: shown.compare }, overlayOn), "supporting $ drivers"),
              ]
            : [
                source("Invoice Variance", visibleHref(scoped, "/invoice-dash/variance", { compare: shown.compare }, overlayOn), "MoM / YoY drivers"),
                source("Invoice Overview", visibleHref(scoped, "/invoice-dash/overview", undefined, overlayOn), "house invoice $"),
              ],
          nextSteps: scorecardMetric
            ? [
                step("Open Sales Scorecard", visibleHref(scoped, "/executive-scorecards/sales", undefined, overlayOn)),
                step("Invoice Variance", visibleHref(scoped, "/invoice-dash/variance", { compare: shown.compare }, overlayOn)),
                step("Morning Brief", visibleHref(scoped, "/executive-overview", undefined, overlayOn)),
              ]
            : [
                step("Open Invoice Variance", visibleHref(scoped, "/invoice-dash/variance", { compare: shown.compare }, overlayOn)),
                step("Invoice Overview", visibleHref(scoped, "/invoice-dash/overview", undefined, overlayOn)),
                step("Morning Brief", visibleHref(scoped, "/executive-overview", undefined, overlayOn)),
              ],
        };
      } catch (e: any) {
        return failed(e, "Why-down drivers failed");
      }
    },
  },
  {
    name: "get_inventory_shorts",
    description: "Inventory shorts: at-risk SKU count, short $, zero-on-hand with demand, and the worst short products.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        const q = withScopedTenantTags(parseInventoryQuery(askRequest(scoped, "/api/inventory/lacking")), askTenantOpts(scoped));
        const bundle = await loadInventoryBundle(scoped.companyTag, askTenantOpts(scoped));
        const data = buildLacking(bundle, q);
        return {
          ok: true,
          data: {
            asOf: data.asOf,
            kpis: data.kpis,
            worst: firstN(data.worst, 8).map(function (row: any) {
              return pick(row, ["tenant", "prod", "vendor", "rank", "oh", "onPo", "shortQty", "shortValue", "weeksCover"]);
            }),
            zeroOh: firstN(data.zeroOh, 6),
          },
          sources: [source("Inventory Shorts", href(scoped, "/inventory-dash/shorts"), "short $ / at-risk SKUs")],
          nextSteps: [
            step("Work inventory shorts", href(scoped, "/inventory-dash/shorts")),
            step("Inventory value", href(scoped, "/inventory-dash/value")),
          ],
        };
      } catch (e: any) {
        return failed(e, "Inventory shorts failed");
      }
    },
  },
  {
    name: "get_inventory_gmroi",
    description:
      "Inventory GMROI and turns at SKU/filter grain: annualized GMROI, sales turns, GM%, DIO, and the highest/lowest GMROI products. Distinct from GL Dash GMROI (YTD GL GP / GL inventory).",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        const q = withScopedTenantTags(parseInventoryQuery(askRequest(scoped, "/api/inventory/gmroi")), askTenantOpts(scoped));
        const bundle = await loadInventoryBundle(scoped.companyTag, askTenantOpts(scoped));
        const data = buildGmroi(bundle, q);
        return {
          ok: true,
          data: {
            asOf: data.asOf,
            kpis: data.kpis,
            byLine: firstN(data.byLine, 6).map(function (row: any) {
              return pick(row, ["label", "gmroi", "turns", "gmPct", "value", "gp12w"]);
            }),
            topGmroi: firstN(data.topGmroi, 6).map(function (row: any) {
              return pick(row, ["tenant", "prod", "vendor", "rank", "gmroi", "turns", "gmPct", "value", "gp12w"]);
            }),
            lowGmroi: firstN(data.lowGmroi, 6).map(function (row: any) {
              return pick(row, ["tenant", "prod", "vendor", "rank", "gmroi", "turns", "value", "gp12w"]);
            }),
          },
          sources: [source("GMROI / Turns", href(scoped, "/inventory-dash/gmroi"), "SKU GMROI / inventory turns")],
          nextSteps: [
            step("Open GMROI / Turns", href(scoped, "/inventory-dash/gmroi")),
            step("Inventory Overview", href(scoped, "/inventory-dash/overview")),
          ],
        };
      } catch (e: any) {
        return failed(e, "Inventory GMROI failed");
      }
    },
  },
  {
    name: "get_ops_backorders",
    description: "Operations backorders: open BO lines/$, average age, top warehouses and products still short.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        const q = withScopedTenantTags(
          parseOpsQuery(askRequest(scoped, "/api/ops/backorders"), scoped.salesmanScope),
          askTenantOpts(scoped)
        );
        const data = await loadBackorders(q);
        const totals = data.totals || {};
        const previewLines = Array.isArray(data.openOrders) ? data.openOrders.length : 0;
        const matchingLines = Number(totals.matchingLines || totals.lines || 0);
        const limited = matchingLines > previewLines;
        return {
          ok: true,
          data: {
            totals: totals,
            scope: limited
              ? "Totals cover every matching open backorder line (" +
                matchingLines +
                " lines, $ " +
                totals.openAmt +
                ", average age " +
                totals.orderAge +
                " days). openOrders is only the oldest " +
                previewLines +
                " lines. Do not sum that list or treat its average age as the book."
              : "Totals cover every matching open backorder line.",
            byWarehouse: firstN(data.byWarehouse, 8),
            byProd: firstN(data.byProd, 8),
            openOrders: firstN(data.openOrders, 6),
          },
          sources: [source("Operations Backorders", href(scoped, "/operations-dash/backorders"), "open BO $ / age")],
          nextSteps: [
            step("Open backorders", href(scoped, "/operations-dash/backorders")),
            step("Operations Overview", href(scoped, "/operations-dash/overview")),
          ],
        };
      } catch (e: any) {
        return failed(e, "Operations backorders failed");
      }
    },
  },
  {
    name: "get_purchasing_late_inbound",
    description: "Late inbound POs: still-open purchase orders past request/promise date, with vendor and open $.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        const q = withScopedTenantTags(parsePurchasingQuery(askRequest(scoped, "/api/purchasing/late-inbound")), askTenantOpts(scoped));
        const data = await loadLateInbound(q);
        return {
          ok: true,
          data: {
            totals: data.totals,
            rows: firstN(data.rows, 8).map(function (row: any) {
              return pick(row, ["poNum", "vendor", "buyer", "dueDate", "openValue", "ageDays", "status"]);
            }),
          },
          sources: [source("Late inbound", href(scoped, "/purchasing-dash/late-inbound"), "overdue open POs")],
          nextSteps: [
            step("Late inbound POs", href(scoped, "/purchasing-dash/late-inbound")),
            step("Open POs", href(scoped, "/purchasing-dash/open-pos")),
          ],
        };
      } catch (e: any) {
        return failed(e, "Late inbound failed");
      }
    },
  },
  {
    name: "get_gl_ratios",
    description: "GL financial ratios as-of: quick/cash ratio, DSO/DIO/DPO, cash conversion cycle, GMROI, working capital.",
    parameters: schema(),
    run: async function (ctx, args) {
      const denied = refuseGl(ctx);
      if (denied) return denied;
      const scoped = withFilters(ctx, args);
      const result = await callGet(getGlRatios, scoped, "/api/gl/ratios");
      if (!result.ok) return result;
      const d = result.data || {};
      return {
        ok: true,
        data: {
          asOf: d.asOf,
          netSales: d.netSales,
          cash: d.cash,
          inventory: d.inventory,
          currentAssets: d.currentAssets,
          currentLiabilities: d.currentLiabilities,
          cards: firstN(d.cards, 12),
          alignmentBanner: d.alignmentBanner || null,
        },
        sources: [source("Financial Ratios", href(scoped, "/gl-dash/ratios"), "quick ratio / CCC / GMROI")],
        nextSteps: [
          step("Open Financial Ratios", href(scoped, "/gl-dash/ratios")),
          step("Inventory GMROI / turns", href(scoped, "/inventory-dash/gmroi")),
        ],
      };
    },
  },
  {
    name: "get_gl_cash_flow",
    description: "GL cash-flow statement: begin/end cash, period activity, RECONCILED rollforward, operating/investing/financing, net income, and the largest source/use.",
    parameters: schema(),
    run: async function (ctx, args) {
      const denied = refuseGl(ctx);
      if (denied) return denied;
      const scoped = withFilters(ctx, args);
      const result = await callGet(getGlCashFlow, scoped, "/api/gl/cash-flow");
      if (!result.ok) return result;
      const d = result.data || {};
      return {
        ok: true,
        data: {
          year: d.year,
          asOf: d.asOf,
          asOfLabel: d.asOfLabel,
          beginCash: d.beginCash,
          endCash: d.endCash,
          periodActivity: d.periodActivity,
          impliedEndCash: d.impliedEndCash,
          netChange: d.netChange,
          operating: d.operating,
          investing: d.investing,
          financing: d.financing,
          netIncome: d.netIncome,
          depreciation: d.depreciation,
          ties: d.ties,
          recon: d.recon
            ? { status: d.recon.status, label: d.recon.label, note: d.recon.note }
            : undefined,
          residual: d.other,
          residualNote: d.trust && d.trust.residualNote,
          nonCash: d.nonCash,
          unmappedAccounts: d.trust && d.trust.unmappedAccounts,
          unmappedAccountCount: d.trust && d.trust.unmappedAccounts ? d.trust.unmappedAccounts.length : 0,
          source: d.source,
          use: d.use,
          alignmentBanner: d.alignmentBanner || null,
        },
        sources: [source("GL Cash Flow", href(scoped, "/gl-dash/cash-flow"), "operating / investing / financing")],
        nextSteps: [
          step("Open Cash Flow", href(scoped, "/gl-dash/cash-flow")),
          step("GL Overview", href(scoped, "/gl-dash/overview")),
        ],
      };
    },
  },
  {
    name: "get_predictions",
    description:
      "Rule-based forecasts (not facts): stockout, slow-movers, overstock, location imbalance, churn, buy-gap, margin erosion, late POs, supplier reliability, collections. Each item has a rule-based High/Medium/Low label (not a probability), drivers, and one action. Types without location data are skipped.",
    parameters: schema({
      type: {
        type: "string",
        description:
          "Optional predictor id: stockout, slow_mover, overstock, location_imbalance, churn, buy_gap, margin_erosion, late_po, supplier_reliability, collections",
      },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const wanted = argText(args, "type").toLowerCase();
      const result = await runPredictions({
        request: scoped.request,
        companyTag: scoped.companyTag,
        tenantScope: scoped.tenantScope,
        tenantTags: scoped.tenantScope && scoped.tenantScope.tenantTags,
        year: scoped.year,
        month: scoped.month,
        salesman: scoped.salesman,
        branch: scoped.branch,
        productLine: scoped.productLine,
        priceGroup: scoped.priceGroup,
        allowedTabs: scoped.allowedTabs,
        isMaster: scoped.isMaster,
      });
      const groups = wanted
        ? result.groups.filter(function (row) {
            return row.type === wanted;
          })
        : result.groups;
      const compact = groups.map(function (group) {
        return {
          type: group.type,
          typeLabel: group.typeLabel,
          skipped: group.skipped,
          skipReason: group.skipReason,
          items: firstN(group.items, 5).map(function (item: any) {
            return askMikePrediction(item);
          }),
        };
      });
      const firstHref = result.predictions[0] && result.predictions[0].href;
      return {
        ok: true,
        data: {
          disclaimer: result.disclaimer,
          labeled: true,
          groups: compact,
        },
        sources: [
          source("Ask Mike Predict", href(scoped, "/executive-overview"), "labeled forecasts"),
          source("Morning Brief", href(scoped, "/executive-overview"), "nightly forecasts"),
        ],
        nextSteps: firstHref
          ? [step("Open the top forecast action", firstHref), step("Morning Brief forecasts", href(scoped, "/executive-overview"))]
          : [step("Morning Brief forecasts", href(scoped, "/executive-overview"))],
      };
    },
  },
];

for (let i = 0; i < COLLECTIONS_ASK_TOOLS.length; i++) {
  ASK_TOOLS.push(COLLECTIONS_ASK_TOOLS[i]);
}
for (let i = 0; i < CRM_ASK_TOOLS.length; i++) {
  ASK_TOOLS.push(CRM_ASK_TOOLS[i]);
}

const BY_NAME: Record<string, AskToolDef> = {};
for (let i = 0; i < ASK_TOOLS.length; i++) {
  BY_NAME[ASK_TOOLS[i].name] = ASK_TOOLS[i];
}

export function openaiAskTools(opts?: { surface?: string; allowCrm?: boolean }) {
  const surface = opts && String(opts.surface || "").trim();
  const collectionsOnly = surface === "collections";
  const crmOnly = surface === "crm";
  const allowCrm = !opts || opts.allowCrm !== false;
  const out: {
    type: "function";
    function: { name: string; description: string; parameters: AskToolDef["parameters"] };
  }[] = [];
  for (let i = 0; i < ASK_TOOLS.length; i++) {
    const tool = ASK_TOOLS[i];
    if (collectionsOnly && tool.name.indexOf("get_collections_") !== 0) continue;
    if (crmOnly && tool.name.indexOf("get_crm_") !== 0) continue;
    if (tool.name.indexOf("get_crm_") === 0 && !allowCrm) continue;
    if (
      !collectionsOnly &&
      !crmOnly &&
      tool.name.indexOf("get_crm_") === 0 &&
      tool.name !== "get_crm_open_opps_dash" &&
      tool.name !== "get_crm_coaching"
    ) {
      continue;
    }
    out.push({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    });
  }
  return out;
}

export function askToolNames() {
  const out: string[] = [];
  for (let i = 0; i < ASK_TOOLS.length; i++) out.push(ASK_TOOLS[i].name);
  return out;
}

export function askToolAcceptsProduct(name: string) {
  const tool = BY_NAME[name];
  return !!(tool && tool.parameters && tool.parameters.properties && tool.parameters.properties.product);
}

export { hrefHasProductFilter };

function hrefPathname(href: string) {
  const raw = String(href || "").trim();
  const q = raw.indexOf("?");
  return q >= 0 ? raw.slice(0, q) : raw;
}

function isMarginOrOrdersHref(href: string) {
  const path = hrefPathname(href);
  return path === "/invoice-dash/margin" || path === "/open-order-dash/orders";
}

export function scopeAskSkuChipLinks<T extends { href?: string | null; label?: string | null }>(
  rows?: T[] | null,
  product?: string,
  matchPool?: { href?: string | null }[] | null
): T[] {
  const list = Array.isArray(rows) ? rows : [];
  const sku = String(product || "").trim();
  const pool = Array.isArray(matchPool) ? matchPool : list;
  let skuTurn = !!(sku && sku.toLowerCase() !== "all");
  if (!skuTurn) {
    for (let i = 0; i < pool.length; i++) {
      if (hrefHasProductFilter(String(pool[i] && pool[i].href ? pool[i].href : ""))) {
        skuTurn = true;
        break;
      }
    }
  }
  if (!skuTurn) return list.slice();

  const scopedByPath: Record<string, string> = {};
  for (let i = 0; i < pool.length; i++) {
    const href = String(pool[i] && pool[i].href ? pool[i].href : "");
    if (!hrefHasProductFilter(href)) continue;
    const path = hrefPathname(href);
    if (!scopedByPath[path]) scopedByPath[path] = href;
  }

  const out: T[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row) continue;
    const href = String(row.href || "");
    if (!isMarginOrOrdersHref(href)) {
      out.push(row);
      continue;
    }
    if (hrefHasProductFilter(href)) {
      out.push(row);
      continue;
    }
    const match = scopedByPath[hrefPathname(href)];
    if (match) {
      out.push(Object.assign({}, row, { href: match }));
      continue;
    }
    // Unscoped margin/orders on a SKU turn would reopen company-wide data
    // ($27.18M / 540 orders). Prefer the scoped sibling; otherwise drop.
  }
  return out;
}

export async function runAskTool(
  name: string,
  ctx: AskContext,
  args: Record<string, unknown>
): Promise<AskToolResult> {
  const tool = BY_NAME[name];
  if (!tool) return { ok: false, error: "Unknown tool" };
  try {
    if (isAskGlTool(name)) {
      const denied = refuseGl(ctx);
      if (denied) return denied;
    }
    const demoOn = await sessionDemoEnabled();
    if (demoOn) {
      const tag = ctx.companyTag == null ? "" : String(ctx.companyTag).trim();
      if (tag && !askProductCandidates(tag)) {
        await loadProductLineCandidates(tag);
      }
    }
    return await tool.run(Object.assign({}, ctx, { demo: demoOn }), args || {});
  } catch (e: any) {
    return { ok: false, error: askFailedError(e, "Tool failed") };
  }
}

export function mergeAskSources(existing: AskSource[], next?: AskSource[]) {
  const out = existing.slice();
  if (!next) return out;
  for (let i = 0; i < next.length; i++) {
    const src = next[i];
    if (!src || !src.href) continue;
    let found = false;
    for (let j = 0; j < out.length; j++) {
      if (out[j].href === src.href) {
        found = true;
        break;
      }
    }
    if (!found) out.push(src);
  }
  return out;
}

export function mergeAskNextSteps(existing: AskNextStep[], next?: AskNextStep[]) {
  const out = existing.slice();
  if (next) {
    for (let i = 0; i < next.length; i++) {
      const stepRow = next[i];
      if (!stepRow || !stepRow.href || !stepRow.label) continue;
      let found = false;
      for (let j = 0; j < out.length; j++) {
        if (out[j].href === stepRow.href) {
          found = true;
          break;
        }
      }
      if (!found) out.push(stepRow);
    }
  }
  return scopeAskSkuChipLinks(out).slice(0, 3);
}
