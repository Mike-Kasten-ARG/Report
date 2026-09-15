import { GET as getExecutiveOverview } from "../api/executive-overview/route";
import { GET as getSalesScorecard } from "../api/sales-scorecard/route";
import { GET as getCustomerScorecard } from "../api/customer-scorecard/route";
import { GET as getVendorScorecard } from "../api/vendor-scorecard/route";
import { GET as getInvoiceKpis } from "../api/kpis/route";
import { GET as getOpenOrders } from "../api/open-orders/route";
import { GET as getQuotes } from "../api/quotes/route";
import { GET as getArOpen } from "../api/ar/open/route";
import { GET as getApOpen } from "../api/ap/open/route";
import { GET as getGlOverview } from "../api/gl/overview/route";
import { dashHref } from "./dashHref";
import { loadPurchasingOverview } from "./purchasingLib";
import { parsePurchasingQuery } from "./purchasingQuery";
import { loadReturnsOverview } from "./returnsLib";
import { parseReturnsQuery } from "./returnsQuery";
import { buildOverview, loadInventoryBundle } from "./inventoryLib";
import { parseInventoryQuery } from "./inventoryQuery";
import { loadOverview as loadOpsOverview } from "./opsLib";
import { parseOpsQuery } from "./opsQuery";

export type AskSource = { label: string; href: string };

export type AskToolResult = {
  ok: boolean;
  error?: string;
  data?: any;
  sources?: AskSource[];
};

export type AskContext = {
  request: Request;
  companyTag: string | null;
  year: string;
  month: string;
  salesman: string;
  branch: string;
};

type AskToolDef = {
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

function withFilters(ctx: AskContext, args: Record<string, unknown>): AskContext {
  return {
    request: ctx.request,
    companyTag: ctx.companyTag,
    year: overrideFilter(ctx.year, args.year),
    month: overrideFilter(ctx.month, args.month),
    salesman: overrideFilter(ctx.salesman, args.salesman),
    branch: overrideFilter(ctx.branch, args.branch),
  };
}

function argText(args: Record<string, unknown>, key: string) {
  const text = String(args[key] == null ? "" : args[key]).trim();
  return text && text !== "all" ? text : "";
}

function askSearchParams(ctx: AskContext, extra?: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  if (ctx.year && ctx.year !== "all") params.set("year", ctx.year);
  if (ctx.month && ctx.month !== "all") params.set("month", ctx.month);
  if (ctx.salesman && ctx.salesman !== "all") params.set("salesman", ctx.salesman);
  if (ctx.branch && ctx.branch !== "all") params.set("branch", ctx.branch);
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

function askRequest(ctx: AskContext, path: string, extra?: Record<string, string | undefined>) {
  const qs = askSearchParams(ctx, extra).toString();
  return new Request("http://ask.local" + path + (qs ? "?" + qs : ""), {
    headers: ctx.request.headers,
    method: "GET",
  });
}

function href(ctx: AskContext, path: string, extra?: Record<string, string | undefined>) {
  return dashHref(
    path,
    { year: ctx.year, month: ctx.month, salesman: ctx.salesman, branch: ctx.branch },
    extra
  );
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
      return { ok: false, error: String((data && data.error) || "Request failed") };
    }
    return { ok: true, data: data };
  } catch (e: any) {
    return { ok: false, error: e && e.message ? String(e.message) : "Request failed" };
  }
}

function failed(error: string): AskToolResult {
  return { ok: false, error: error };
}

const ASK_TOOLS: AskToolDef[] = [
  {
    name: "get_executive_overview",
    description: "Company health snapshot: YTD/MTD sales and GP, AR/AP, inventory, fill rate, shorts, expiring quotes.",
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
        data: {
          window: d.windows,
          gradeLetter: d.gradeLetter,
          gradeScore: d.gradeScore,
          yesterday: d.yesterday,
          mtd: d.mtd,
          ytd: d.ytd,
          lytd: d.lytd,
          ytdGp: d.ytdGp,
          mtdVsLmtdPct: d.mtdVsLmtdPct,
          ytdVsLytdPct: d.ytdVsLytdPct,
          ar: d.ar,
          arOverdue: d.arOverdue,
          arOverduePct: d.arOverduePct,
          ap: d.ap,
          apOverdue: d.apOverdue,
          inventoryValue: d.inventoryValue,
          workingCapital: d.workingCapital,
          fillRate: d.fillRate,
          shortValue: d.shortValue,
          atRiskSkus: d.atRiskSkus,
          expiringQuotes: d.expiringQuotes,
          expiringQuoteDollars: d.expiringQuoteDollars,
          exceptions: firstN(d.exceptions, 8),
        },
        sources: [{ label: "Morning Briefing", href: href(scoped, "/executive-overview") }],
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
      const d = result.data || {};
      return {
        ok: true,
        data: {
          vsLabel: d.vsLabel,
          ytdStart: d.ytdStart,
          ytdEnd: d.ytdEnd,
          score: d.score,
          grade: d.grade,
          invoices: d.invoices,
          metrics: d.metrics,
          mom: d.mom,
        },
        sources: [{ label: "Sales Scorecard", href: href(scoped, "/executive-scorecards/sales") }],
      };
    },
  },
  {
    name: "get_customer_scorecard",
    description: "Score one customer (or the top account by sales) vs peers: sales, GP%, growth, on-time, conversion.",
    parameters: schema({
      customer: { type: "string", description: "Customer number or name; omit for the top account" },
    }),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const customer = argText(args, "customer");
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
        sources: [{ label: "Customer Scorecard", href: selectedHref }],
      };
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
      const vendor = argText(args, "vendor");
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
        sources: [{ label: "Vendor Scorecard", href: selectedHref }],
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
          { label: "Invoice Overview", href: href(scoped, "/invoice-dash/overview") },
          { label: "Invoice Detail", href: href(scoped, "/invoice-dash/detail") },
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
        const q = Object.assign({}, parsePurchasingQuery(askRequest(scoped, "/api/purchasing/overview")), {
          companyTag: scoped.companyTag,
        });
        const data = await loadPurchasingOverview(q);
        return {
          ok: true,
          data: {
            window: data.windows,
            vsLabel: data.vsLabel,
            kpiLabel: data.kpiLabel,
            kpis: data.kpis,
            topVendors: firstN(data.topVendors, 8),
            needsAttention: firstN(data.needsAttention, 6),
          },
          sources: [
            { label: "Purchasing Overview", href: href(scoped, "/purchasing-dash/overview") },
            { label: "Open POs", href: href(scoped, "/purchasing-dash/open-pos") },
          ],
        };
      } catch (e: any) {
        return failed(e && e.message ? String(e.message) : "Purchasing overview failed");
      }
    },
  },
  {
    name: "get_returns_overview",
    description: "Return $ / qty / GP, percent of sales, and top return customers and products for the window.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      try {
        const q = Object.assign({}, parseReturnsQuery(askRequest(scoped, "/api/returns/overview")), {
          companyTag: scoped.companyTag,
        });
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
            { label: "Returns Overview", href: href(scoped, "/returns-dash/overview") },
            { label: "Return Customers", href: href(scoped, "/returns-dash/customers") },
          ],
        };
      } catch (e: any) {
        return failed(e && e.message ? String(e.message) : "Returns overview failed");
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
        const q = Object.assign({}, parseInventoryQuery(askRequest(scoped, "/api/inventory/overview")), {
          companyTag: scoped.companyTag,
        });
        const bundle = await loadInventoryBundle(scoped.companyTag);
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
            { label: "Inventory Overview", href: href(scoped, "/inventory-dash/overview") },
            { label: "Inventory Shorts", href: href(scoped, "/inventory-dash/shorts") },
          ],
        };
      } catch (e: any) {
        return failed(e && e.message ? String(e.message) : "Inventory overview failed");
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
        const q = Object.assign({}, parseOpsQuery(askRequest(scoped, "/api/ops/overview")), {
          companyTag: scoped.companyTag,
        });
        const data = await loadOpsOverview(q);
        return {
          ok: true,
          data: {
            kpiLabel: data.kpiLabel,
            vsLabel: data.vsLabel,
            kpis: data.kpis,
          },
          sources: [{ label: "Operations Overview", href: href(scoped, "/operations-dash/overview") }],
        };
      } catch (e: any) {
        return failed(e && e.message ? String(e.message) : "Operations overview failed");
      }
    },
  },
  {
    name: "get_open_orders_summary",
    description: "Open sales-order $ / count / GP and quote $ / conversion / expired share.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const [orders, quotes] = await Promise.all([
        callGet(getOpenOrders, scoped, "/api/open-orders"),
        callGet(getQuotes, scoped, "/api/quotes"),
      ]);
      if (!orders.ok && !quotes.ok) {
        return failed(orders.error || quotes.error || "Open orders and quotes failed");
      }
      const sources: AskSource[] = [];
      if (orders.ok) sources.push({ label: "Open Orders", href: href(scoped, "/open-order-dash/orders") });
      if (quotes.ok) sources.push({ label: "Open Quotes", href: href(scoped, "/open-order-dash/quotes") });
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
      };
    },
  },
  {
    name: "get_ar_ap_summary",
    description: "Open AR and AP balances, overdue $ / count, and top overdue customers or vendors.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const [ar, ap] = await Promise.all([
        callGet(getArOpen, scoped, "/api/ar/open"),
        callGet(getApOpen, scoped, "/api/ap/open"),
      ]);
      if (!ar.ok && !ap.ok) return failed(ar.error || ap.error || "AR/AP failed");
      const sources: AskSource[] = [];
      if (ar.ok) sources.push({ label: "AR Open", href: href(scoped, "/ar-ap-dash/open") });
      if (ap.ok) sources.push({ label: "AP Open", href: href(scoped, "/ar-ap-dash/ap-open") });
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
      };
    },
  },
  {
    name: "get_gl_overview",
    description: "GL as-of net sales, gross margin %, quick ratio, and top group balances vs prior year.",
    parameters: schema(),
    run: async function (ctx, args) {
      const scoped = withFilters(ctx, args);
      const result = await callGet(getGlOverview, scoped, "/api/gl/overview");
      if (!result.ok) return result;
      const d = result.data || {};
      return {
        ok: true,
        data: {
          kpis: d.kpis,
          compare: firstN(d.compare, 8),
        },
        sources: [
          { label: "GL Overview", href: href(scoped, "/gl-dash/overview") },
          { label: "Financial Ratios", href: href(scoped, "/gl-dash/ratios") },
        ],
      };
    },
  },
];

const BY_NAME: Record<string, AskToolDef> = {};
for (let i = 0; i < ASK_TOOLS.length; i++) {
  BY_NAME[ASK_TOOLS[i].name] = ASK_TOOLS[i];
}

export function openaiAskTools() {
  const out: {
    type: "function";
    function: { name: string; description: string; parameters: AskToolDef["parameters"] };
  }[] = [];
  for (let i = 0; i < ASK_TOOLS.length; i++) {
    const tool = ASK_TOOLS[i];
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

export async function runAskTool(
  name: string,
  ctx: AskContext,
  args: Record<string, unknown>
): Promise<AskToolResult> {
  const tool = BY_NAME[name];
  if (!tool) return { ok: false, error: "Unknown tool" };
  try {
    return await tool.run(ctx, args || {});
  } catch (e: any) {
    return { ok: false, error: e && e.message ? String(e.message) : "Tool failed" };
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
