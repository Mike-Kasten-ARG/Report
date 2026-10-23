// @ts-nocheck
import { GET as getSalesScorecard } from "../../api/sales-scorecard/route";
import { GET as getKpis } from "../../api/kpis/route";
import { GET as getInvoiceMargin } from "../../api/invoice/margin/route";
import { GET as getOpenOrders } from "../../api/open-orders/route";
import { GET as getQuotes } from "../../api/quotes/route";
import { GET as getArOpen } from "../../api/ar/open/route";
import { GET as getFilters } from "../../api/filters/route";
import { dashHref } from "../dashHref";
import { getSql, parseYearMonth } from "../db";
import { ytdLytdWindow } from "../years";
import { SALESMAN_NONE_SENTINEL } from "../auth/userTypes";
import type { SalesmanScope } from "../auth/salesmanFilter";
import { isDemoSalesmanDisplayName, resolveInformSalesman } from "../demo/overlay";
import { loadInvoiceDrilldown } from "../loadInvoiceDrilldown";
import { loadOpenOrderDrilldown } from "../loadOpenOrderDrilldown";
import { buildSalesDigIn } from "../scorecardDigIn";
import {
  callGet,
  firstText,
  num,
  polish360Headline,
  resolve360SalesmanScope,
  resolveSalesman360Selection,
  scopedRequest,
  sliceOf,
  text,
  type Mikes360Filters,
  type Mikes360LoadMode,
} from "./assemble";
import {
  buildSalesman360Brief,
  defaultSalesman360Sources,
  polishSalesman360Brief,
  salesman360Prompt,
  salesmanLetterGrade,
  type Salesman360Brief,
  type Salesman360Snap,
  type Salesman360Source,
} from "./salesmanBrief";
import { OPEN_QUOTE_TABLE_LIMIT, clipOpenQuoteTable, outstandingQuoteTotals } from "../quoteDashboardStatus";
import { resolveScopedTenantTags, scopeTagOpts } from "../tenantScopeQuery";

export type Salesman360LoadOpts = Mikes360Filters & {
  request: Request;
  companyTag: string | null;
  skipNarrative?: boolean;
  mode?: Mikes360LoadMode;
  scope?: SalesmanScope | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
};

/** Header merchandise in the calendar YTD window, same grain as the salesman YTD KPI. */
async function loadSalesmanYtdCustomers(opts: {
  request: Request;
  companyTag: string | null;
  salesman: string;
  branch: string;
  salesmanScope?: SalesmanScope | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
}) {
  const sql = getSql();
  const parsed = parseYearMonth(opts.request, undefined, resolve360SalesmanScope(opts.salesmanScope));
  const ytd = ytdLytdWindow(parsed.year, parsed.month);
  const salesman = opts.salesman;
  const branchRaw = String(opts.branch || parsed.branch || "").trim();
  const branch = !branchRaw || branchRaw.toLowerCase() === "all" ? "" : branchRaw;
  const companyTag = opts.companyTag;
  const tenantTags = resolveScopedTenantTags(scopeTagOpts(opts));
  const ytdStart = ytd.ytdStart;
  const ytdEnd = ytd.ytdEnd;
  const lytdStart = ytd.lytdStart;
  const lytdEnd = ytd.lytdEnd;
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
      MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as lytd,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as gp
    FROM public.nte_invoice_h h
    WHERE 1=1
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      AND h.inv_date IS NOT NULL
      AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
      AND LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x)
      AND (${branch}::text IS NULL OR ${branch} = '' OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    GROUP BY 1
    HAVING COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) <> 0
    ORDER BY sales DESC NULLS LAST
    LIMIT 8
  `;
  const customers: { cust: string; name: string; sales: number; gp: number; gpPct: number | null; growthPct: number | null }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const sales = num(rows[i].sales);
    const lytd = num(rows[i].lytd);
    const gp = num(rows[i].gp);
    customers.push({
      cust: text(rows[i].cust),
      name: text(rows[i].name) || text(rows[i].cust),
      sales: sales,
      gp: gp,
      gpPct: sales > 0 ? Math.round((gp / sales) * 1000) / 10 : null,
      growthPct: lytd > 0 ? Math.round(((sales - lytd) / lytd) * 1000) / 10 : null,
    });
  }
  return customers;
}

function metricNum(metrics: any, id: string, key: string) {
  const row = metrics && metrics[id];
  if (!row || row[key] == null || !Number.isFinite(Number(row[key]))) return null;
  return Number(row[key]);
}

async function polishBrief(request: Request, snap: Salesman360Snap, brief: Salesman360Brief) {
  const polished = await polish360Headline(
    request,
    "You are Mike. Rewrite the supplied salesman headline only. Do not invent metrics.",
    salesman360Prompt(snap, brief)
  );
  if (!polished.text) return { brief: brief, source: "rules" as const };
  return { brief: polishSalesman360Brief(brief, polished.text), source: polished.source };
}

function emptySalesman360None() {
  return {
    salesmen: [],
    selectedSalesman: SALESMAN_NONE_SENTINEL,
    identity: null,
    sales: null,
    scorecard: null,
    customerScorecard: null,
    topCustomers: null,
    margin: null,
    ar: null,
    orders: null,
    invoices: null,
    quotes: null,
    hrefs: {},
    sources: [],
    mikeBrief: null,
    mikeSource: "rules",
    errors: [],
    error: undefined,
  };
}

export async function loadSalesman360(opts: Salesman360LoadOpts) {
  resolveScopedTenantTags(scopeTagOpts(opts));
  const selection = resolveSalesman360Selection(opts.salesman, opts.scope);
  if (selection.kind === "none") {
    return emptySalesman360None();
  }
  let selected = selection.salesman;
  const mode: Mikes360LoadMode = opts.mode === "core" || opts.mode === "slices" ? opts.mode : "full";
  const listFilters: Mikes360Filters = {
    year: opts.year,
    month: opts.month,
    salesman: "",
    branch: opts.branch,
    tenant: text(opts.companyTag),
  };
  if (selected && selected !== "all" && isDemoSalesmanDisplayName(selected)) {
    const filterList = await callGet(getFilters, opts.request, "/api/filters", listFilters);
    const listed = Array.isArray(filterList.data && filterList.data.salesmen) ? filterList.data.salesmen : [];
    selected = resolveInformSalesman(selected, listed) || selected;
  }
  const filters: Mikes360Filters = {
    year: opts.year,
    month: opts.month,
    salesman: selected && selected !== "all" ? selected : "",
    branch: opts.branch,
    tenant: text(opts.companyTag),
  };

  if (!filters.salesman) {
    const tenantTags = resolveScopedTenantTags(scopeTagOpts(opts));
    const sql = getSql();
    let salesmen: { salesman: string; name: string }[] = [];
    try {
      const rows = await sql`
        SELECT
          COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
          MAX(COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')) as name
        FROM public.nte_invoice_h h
        WHERE TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          AND NULLIF(TRIM(h.slsman), '') IS NOT NULL
        GROUP BY 1
        ORDER BY 1
        LIMIT 2000
      `;
      for (let i = 0; i < rows.length; i++) {
        const code = text(rows[i].salesman);
        if (code) salesmen.push({ salesman: code, name: text(rows[i].name) || code });
      }
    } catch {
      salesmen = [];
    }
    return {
      salesmen: salesmen,
      selectedSalesman: "",
      identity: null,
      sales: null,
      scorecard: null,
      customerScorecard: null,
      topCustomers: null,
      margin: null,
      ar: null,
      orders: null,
      invoices: null,
      quotes: null,
      hrefs: {},
      sources: [],
      mikeBrief: null,
      mikeSource: "rules",
      errors: [],
      error: undefined,
    };
  }

  const invoiceReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "invoice",
    metric: "invoices",
    pageSize: "8",
  });
  const orderRowsReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "orders",
    pageSize: "8",
  });
  const quoteRowsReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "quotes",
    metric: "quoteOpen",
    pageSize: String(OPEN_QUOTE_TABLE_LIMIT),
  });

  const emptyCall = { ok: true as const, error: "", data: null };
  const emptyDrill = { rows: [], totals: { rows: 0, revenue: 0, gp: 0 } };
  const scorecardCall = function () {
    return callGet(getSalesScorecard, opts.request, "/api/sales-scorecard", filters);
  };
  const sliceCalls = function () {
    return Promise.all([
      callGet(getKpis, opts.request, "/api/kpis", filters),
      loadSalesmanYtdCustomers({
        request: opts.request,
        companyTag: opts.companyTag,
        salesman: filters.salesman,
        branch: filters.branch || "",
        salesmanScope: opts.scope,
        tenantScope: opts.tenantScope,
      })
        .then(function (customers) {
          return { ok: true as const, error: "", data: { vsLabel: "YTD", customers: customers } };
        })
        .catch(function (e: any) {
          return {
            ok: false as const,
            error: e && e.message ? String(e.message) : "YTD customers failed",
            data: null,
          };
        }),
      callGet(getInvoiceMargin, opts.request, "/api/invoice/margin", filters),
      callGet(getOpenOrders, opts.request, "/api/open-orders", filters),
      callGet(getQuotes, opts.request, "/api/quotes", filters),
      callGet(getArOpen, opts.request, "/api/ar/open", filters),
      loadInvoiceDrilldown(invoiceReq).catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Invoice drilldown failed" };
      }),
      loadOpenOrderDrilldown(orderRowsReq, "orders").catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Open order drilldown failed" };
      }),
      loadOpenOrderDrilldown(quoteRowsReq, "quotes").catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Quote drilldown failed" };
      }),
    ]);
  };

  let scorecard = emptyCall;
  let kpis = emptyCall;
  let topCustomers = emptyCall;
  let margin = emptyCall;
  let orders = emptyCall;
  let quotes = emptyCall;
  let ar = emptyCall;
  let invoices: any = emptyDrill;
  let orderRows: any = emptyDrill;
  let quoteRows: any = emptyDrill;
  if (mode === "core") {
    scorecard = await scorecardCall();
  } else if (mode === "slices") {
    [kpis, topCustomers, margin, orders, quotes, ar, invoices, orderRows, quoteRows] = await sliceCalls();
  } else {
    const loaded = await Promise.all([scorecardCall(), sliceCalls()] as const);
    scorecard = loaded[0];
    [kpis, topCustomers, margin, orders, quotes, ar, invoices, orderRows, quoteRows] = loaded[1];
  }

  const salesmen: string[] = [];
  const invoiceRows = !invoices.error && Array.isArray(invoices.rows) ? invoices.rows : [];
  const openOrderList = !orderRows.error && Array.isArray(orderRows.rows) ? orderRows.rows : [];
  const openQuoteList = !quoteRows.error && Array.isArray(quoteRows.rows) ? quoteRows.rows : [];
  const metrics = (scorecard.data && scorecard.data.metrics) || {};
  const kpi = kpis.data || {};

  const ytd = metricNum(metrics, "sales", "current");
  const lytd = metricNum(metrics, "sales", "previous");
  const salesYtd = ytd != null ? ytd : num(kpi.currentRevenue);
  const salesLytd = lytd != null ? lytd : num(kpi.previousRevenue);
  const growthPct =
    metricNum(metrics, "sales", "yoyPct") != null
      ? metricNum(metrics, "sales", "yoyPct")
      : salesLytd > 0
        ? Math.round(((salesYtd - salesLytd) / salesLytd) * 1000) / 10
        : null;
  const gp = metricNum(metrics, "gp", "current");
  const gpValue = gp != null ? gp : num(margin.data && margin.data.marginYtd);
  const gpPct =
    metricNum(metrics, "gpPct", "current") != null
      ? metricNum(metrics, "gpPct", "current")
      : salesYtd > 0
        ? Math.round((gpValue / salesYtd) * 1000) / 10
        : kpi.grossProfitPct != null
          ? num(kpi.grossProfitPct)
          : null;
  const invoicesCount = num((scorecard.data && scorecard.data.invoices) || kpi.invoiceCount || kpi.currentInvoices);
  const customersCount =
    metricNum(metrics, "customers", "current") != null
      ? Number(metricNum(metrics, "customers", "current"))
      : num(kpi.activeCustomers);
  const avgInvoice =
    metricNum(metrics, "avgInvoice", "current") != null
      ? Number(metricNum(metrics, "avgInvoice", "current"))
      : num(kpi.avgInvoiceValue);

  const arKpis = (ar.data && ar.data.kpis) || {};
  const orderKpis = (orders.data && orders.data.kpis) || {};
  const quoteKpis = (quotes.data && quotes.data.kpis) || {};
  const outstandingQuotes = outstandingQuoteTotals(quoteKpis);
  const orderAging = Array.isArray(orders.data && orders.data.aging) ? orders.data.aging : [];
  let agedOpenOrders = 0;
  for (let i = 0; i < orderAging.length; i++) {
    const label = text(orderAging[i].label);
    if (label.indexOf("91") >= 0 || label.indexOf("150") >= 0 || label.indexOf("120") >= 0) {
      agedOpenOrders += num(orderAging[i].value);
    }
  }

  const topRows = Array.isArray(topCustomers.data && topCustomers.data.customers)
    ? topCustomers.data.customers
    : [];
  const topRow = topRows[0] || null;
  const topCustomerSales = num(topRow && topRow.sales);
  const topCustomerShare = salesYtd > 0 && topCustomerSales > 0 ? Math.round((topCustomerSales / salesYtd) * 1000) / 10 : null;

  const attention = Array.isArray(margin.data && margin.data.needsAttention) ? margin.data.needsAttention : [];
  let marginDropName = "";
  let marginDrop = 0;
  for (let i = 0; i < attention.length; i++) {
    if (text(attention[i].kind) === "customer" && num(attention[i].drop) < marginDrop) {
      marginDrop = num(attention[i].drop);
      marginDropName = text(attention[i].name) || text(attention[i].key);
    }
  }

  const name = filters.salesman;
  const code = firstText(invoiceRows, ["slsman", "salesmanCode"]) || firstText(openOrderList, ["salesman"]);
  const letterInfo = salesmanLetterGrade(scorecard.data && scorecard.data.score != null ? Number(scorecard.data.score) : null);

  const hrefs = {
    scorecard: dashHref("/executive-scorecards/sales", filters),
    customerScorecard: dashHref("/executive-scorecards/customer", filters),
    invoices: dashHref("/invoice-dash/overview", filters),
    invoiceDetail: dashHref("/invoice-dash/drilldown", filters, { metric: "invoices" }),
    margin: dashHref("/invoice-dash/margin", filters),
    ar: dashHref("/ar-ap-dash/open", filters),
    arOverdue: dashHref("/ar-ap-dash/open", filters, { overdue: "1" }),
    orders: dashHref("/open-order-dash/orders", filters),
    quotes: dashHref("/open-order-dash/quotes", filters),
    quotesExpiring: dashHref("/open-order-dash/quotes", filters, { expireDays: "14" }),
    topCustomers: dashHref("/invoice-dash/top-products", filters),
  };

  const digIn = scorecard.data
    ? buildSalesDigIn(scorecard.data, {
        year: filters.year,
        month: filters.month,
        salesman: filters.salesman,
        branch: filters.branch,
      })
    : null;
  const hurt: string[] = [];
  const help: string[] = [];
  if (digIn) {
    for (let i = 0; i < digIn.driversHurt.length; i++) hurt.push(digIn.driversHurt[i].name + " — " + digIn.driversHurt[i].detail);
    for (let i = 0; i < digIn.driversHelp.length; i++) help.push(digIn.driversHelp[i].name + " — " + digIn.driversHelp[i].detail);
  }

  const snap: Salesman360Snap = {
    name: name,
    code: code && code !== name ? code : "",
    score: scorecard.data && scorecard.data.score != null ? Number(scorecard.data.score) : null,
    letter: (scorecard.data && scorecard.data.grade) || letterInfo.letter,
    gradeLabel: (scorecard.data && scorecard.data.gradeLabel) || letterInfo.label,
    ytd: salesYtd,
    lytd: salesLytd,
    growthPct: growthPct,
    gp: gpValue,
    gpPct: gpPct,
    invoices: invoicesCount,
    customers: customersCount,
    avgInvoice: avgInvoice,
    arBalance: num(arKpis.balance),
    arOverdue: num(arKpis.overdueAmt),
    arOverduePct: num(arKpis.overduePct),
    openOrders: num(orderKpis.orders),
    openOrderSales: num(orderKpis.sales),
    agedOpenOrders: agedOpenOrders,
    quoteCount: num(quoteKpis.quotes),
    quoteSales: num(quoteKpis.quoted),
    openQuoteCount: outstandingQuotes.count,
    openQuoteSales: outstandingQuotes.sales,
    quoteOpenPct: quoteKpis.openPct != null ? num(quoteKpis.openPct) : null,
    quoteExpiredPct: quoteKpis.expiredPct != null ? num(quoteKpis.expiredPct) : null,
    topCustomerName: text(topRow && (topRow.name || topRow.cust)),
    topCustomerSales: topCustomerSales,
    topCustomerShare: topCustomerShare,
    marginDropName: marginDropName,
    marginDrop: marginDrop,
    hurt: hurt,
    help: help,
    hrefs: hrefs,
  };

  const rulesBrief = buildSalesman360Brief(snap);
  const mike =
    mode === "slices" || opts.skipNarrative
      ? { brief: rulesBrief, source: "skipped" as const }
      : await polishBrief(opts.request, snap, rulesBrief);
  const sources: Salesman360Source[] = defaultSalesman360Sources(hrefs);

  const errors: string[] = [];
  if (!scorecard.ok && scorecard.error) errors.push(scorecard.error);
  if (!kpis.ok && kpis.error) errors.push(kpis.error);
  if (!orders.ok && orders.error) errors.push(orders.error);
  if (!quotes.ok && quotes.error) errors.push(quotes.error);
  if (invoices.error) errors.push(String(invoices.error));

  const payload: any = {
    salesmen: salesmen,
    selectedSalesman: name,
    identity: {
      name: name,
      code: snap.code,
      letter: snap.letter,
      letterLabel: snap.gradeLabel,
    },
    sales: {
      ytd: salesYtd,
      lytd: salesLytd,
      growthPct: growthPct,
      gp: gpValue,
      gpLy: metricNum(metrics, "gp", "previous") != null ? Number(metricNum(metrics, "gp", "previous")) : num(margin.data && margin.data.marginLytd),
      gpPct: gpPct,
      invoices: invoicesCount,
      customers: customersCount,
      avgInvoice: avgInvoice,
      vsLabel: text(scorecard.data && scorecard.data.vsLabel) || text(kpi.compareYear && "LYTD") || "LYTD",
      monthly: Array.isArray(kpi.monthlyRevenue) ? kpi.monthlyRevenue : [],
    },
    scorecard: scorecard.data,
    digIn: digIn,
    customerScorecard: sliceOf(
      {
        peers: topRows.length,
        customers: topRows.slice(0, 12),
        bookSize: topRows.length,
      },
      ""
    ),
    topCustomers: sliceOf(
      topCustomers.ok
        ? {
            vsLabel: text(topCustomers.data && topCustomers.data.vsLabel),
            rows: topRows.slice(0, 8),
          }
        : null,
      topCustomers.error
    ),
    margin: sliceOf(
      margin.ok
        ? {
            marginYtd: num(margin.data && margin.data.marginYtd),
            marginPctYtd: num(margin.data && margin.data.marginPctYtd),
            topCustomers: Array.isArray(margin.data && margin.data.topCustomers)
              ? margin.data.topCustomers.slice(0, 6)
              : [],
            needsAttention: attention.slice(0, 6),
          }
        : null,
      margin.error
    ),
    ar: sliceOf(ar.ok ? { kpis: arKpis } : null, ar.error),
    orders: sliceOf(
      orders.ok
        ? {
            kpis: orderKpis,
            aging: orderAging,
            recent: openOrderList.slice(0, 8),
          }
        : null,
      orders.error
    ),
    invoices: sliceOf(
      invoices.error
        ? null
        : {
            totals: invoices.totals || { rows: invoiceRows.length, revenue: 0, gp: 0 },
            recent: invoiceRows.slice(0, 8),
          },
      invoices.error ? String(invoices.error) : ""
    ),
    quotes: sliceOf(
      quotes.ok
        ? Object.assign(
            {
              kpis: quoteKpis,
            },
            clipOpenQuoteTable(openQuoteList, quoteRows && quoteRows.totals && quoteRows.totals.rows)
          )
        : null,
      quotes.error
    ),
    hrefs: hrefs,
    sources: sources,
    mikeBrief: mike.brief,
    mikeSource: mike.source,
    errors: errors,
    error: !scorecard.ok && scorecard.error ? scorecard.error : undefined,
    gaps: {
      ordersQuotesMatch:
        "Open orders and quotes filter on slsman (code). The salesman pick list uses invoice display name (slmn_name_full or slsman), so those slices can come back empty when the selected value is a full name.",
    },
  };
  if (mode === "slices") {
    return {
      selectedSalesman: payload.selectedSalesman,
      customerScorecard: payload.customerScorecard,
      topCustomers: payload.topCustomers,
      margin: payload.margin,
      ar: payload.ar,
      orders: payload.orders,
      invoices: payload.invoices,
      quotes: payload.quotes,
      errors: payload.errors,
      gaps: payload.gaps,
      partial: "slices",
    };
  }
  if (mode === "core") payload.partial = "core";
  return payload;
}
