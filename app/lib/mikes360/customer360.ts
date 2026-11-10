// @ts-nocheck
import { GET as getCustomerScorecard } from "../../api/customer-scorecard/route";
import { GET as getArOpen } from "../../api/ar/open/route";
import { GET as getOpenOrders } from "../../api/open-orders/route";
import { GET as getQuotes } from "../../api/quotes/route";
import { dashHref } from "../dashHref";
import { loadArDrilldown } from "../loadArDrilldown";
import { loadInvoiceDrilldown } from "../loadInvoiceDrilldown";
import { loadOpenOrderDrilldown } from "../loadOpenOrderDrilldown";
import { loadReturnsOverview } from "../returnsLib";
import { parseReturnsQuery } from "../returnsQuery";
import { customer360ScorecardSelected } from "../customerScorecard";
import { pickDisplayDate } from "../format/display";
import { buildCustomerDigIn } from "../scorecardDigIn";
import type { SalesmanScope } from "../auth/salesmanFilter";
import {
  bucketSums,
  callGet,
  firstText,
  num,
  polish360Headline,
  resolve360SalesmanScope,
  scopedRequest,
  sliceOf,
  text,
  type Mikes360Filters,
  type Mikes360LoadMode,
} from "./assemble";
import { pickAsOfStamp } from "../format/display";
import {
  buildCustomer360InvoiceHrefs,
  customer360Period,
  periodTotalsOf,
  salesCardsFrom360Sources,
} from "./customer360Period";
import {
  buildCustomer360Brief,
  customer360Prompt,
  defaultCustomer360Sources,
  polishCustomer360Brief,
  type Customer360Brief,
  type Customer360Snap,
  type Customer360Source,
} from "./customerBrief";
import { presentCustomerScorecard, presentCustomerSales } from "./scorecardLoadState";
import { OPEN_QUOTE_TABLE_LIMIT, clipOpenQuoteTable, outstandingQuoteTotals } from "../quoteDashboardStatus";
import { displayFilterLabel, incomingRequestLabels } from "../demo/incomingFilterLabel";
import { sessionDemoEnabled } from "../demo/session";
import { getSql } from "../db";
import { resolveScopedTenantTags, scopeTagOpts } from "../tenantScopeQuery";

export type Customer360Filters = Mikes360Filters;

export type Customer360LoadOpts = Customer360Filters & {
  request: Request;
  companyTag: string | null;
  customer: string;
  skipNarrative?: boolean;
  mode?: Mikes360LoadMode;
  salesmanScope?: SalesmanScope | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
};

async function polishBrief(request: Request, snap: Customer360Snap, brief: Customer360Brief) {
  const polished = await polish360Headline(
    request,
    "You are Mike. Rewrite the supplied customer headline only. Do not invent metrics.",
    customer360Prompt(snap, brief)
  );
  if (!polished.text) return { brief: brief, source: "rules" as const };
  return { brief: polishCustomer360Brief(brief, polished.text), source: polished.source };
}

export async function loadCustomer360(opts: Customer360LoadOpts) {
  resolveScopedTenantTags(scopeTagOpts(opts));
  const filters: Customer360Filters = {
    year: opts.year,
    month: opts.month,
    salesman: opts.salesman,
    branch: opts.branch,
    tenant: text(opts.companyTag),
  };
  const customer = text(opts.customer);
  const incomingCustomer = incomingRequestLabels(opts.request, ["customer", "cust"]);
  const demoMode = await sessionDemoEnabled();
  const displayCustomer = demoMode ? displayFilterLabel(incomingCustomer, customer) : null;
  const mode: Mikes360LoadMode = opts.mode === "core" || opts.mode === "slices" ? opts.mode : "full";
  const period = customer360Period(opts.year, opts.month);
  const windowAsOf = period.ytdEnd;
  if (!customer) {
    const tenantTags = resolveScopedTenantTags(scopeTagOpts(opts));
    await getSql()`
      SELECT 1
      FROM public.nte_invoice_h h
      WHERE TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      LIMIT 1
    `;
    return {
      customers: [],
      selectedCustomer: "",
      asOf: pickAsOfStamp([windowAsOf]),
      identity: null,
      sales: null,
      ar: null,
      orders: null,
      invoices: null,
      quotes: null,
      returns: null,
      scorecard: null,
      hrefs: {},
      sources: [],
      mikeBrief: null,
      mikeSource: "rules",
      errors: [],
    };
  }

  // Selection only — score against the same full peer book as the customer scorecard.
  const scorecardExtra = { customer: customer };
  const invoiceReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "invoice",
    metric: "invoices",
    cust: customer,
    pageSize: "8",
    from: period.ytdStart,
    to: period.ytdEnd,
  });
  const ytdTotalsReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "invoice",
    metric: "invoices",
    cust: customer,
    pageSize: "1",
    from: period.ytdStart,
    to: period.ytdEnd,
  });
  const lytdInvoiceReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "invoice",
    metric: "invoices",
    cust: customer,
    pageSize: "1",
    from: period.lytdStart,
    to: period.lytdEnd,
  });
  const arRowsReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "ar-open",
    customer: customer,
    pageSize: "100",
  });
  const orderRowsReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "orders",
    customer: customer,
    pageSize: "8",
  });
  const quoteRowsReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "quotes",
    metric: "quoteOpen",
    customer: customer,
    pageSize: String(OPEN_QUOTE_TABLE_LIMIT),
  });

  const emptyCall = { ok: true as const, error: "", data: null };
  const emptyDrill = { rows: [], totals: { rows: 0, revenue: 0, gp: 0 } };
  const emptyReturns = { ok: true, error: "", data: null };
  const scorecardCall = function () {
    return callGet(getCustomerScorecard, opts.request, "/api/customer-scorecard", filters, scorecardExtra);
  };
  const sliceCalls = function () {
    return Promise.all([
      callGet(getArOpen, opts.request, "/api/ar/open", filters, { customer: customer }),
      callGet(getOpenOrders, opts.request, "/api/open-orders", filters, { customer: customer }),
      callGet(getQuotes, opts.request, "/api/quotes", filters, { customer: customer }),
      loadInvoiceDrilldown(invoiceReq, { salesmanScope: resolve360SalesmanScope(opts.salesmanScope) }).catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Invoice drilldown failed" };
      }),
      loadArDrilldown(arRowsReq, "ar-open", { salesmanScope: resolve360SalesmanScope(opts.salesmanScope) }).catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "AR drilldown failed" };
      }),
      loadOpenOrderDrilldown(orderRowsReq, "orders", { salesmanScope: resolve360SalesmanScope(opts.salesmanScope) }).catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Open order drilldown failed" };
      }),
      loadOpenOrderDrilldown(quoteRowsReq, "quotes", { salesmanScope: resolve360SalesmanScope(opts.salesmanScope) }).catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Quote drilldown failed" };
      }),
      (async function () {
        try {
          const q = Object.assign(
            {},
            parseReturnsQuery(scopedRequest(opts.request, "/api/returns/overview", filters, { customer: customer })),
            { companyTag: opts.companyTag, tenantScope: opts.tenantScope }
          );
          return { ok: true, data: await loadReturnsOverview(q) };
        } catch (e: any) {
          return { ok: false, error: e && e.message ? String(e.message) : "Returns failed", data: null };
        }
      })(),
    ]);
  };

  let scorecard = emptyCall;
  let ar = emptyCall;
  let orders = emptyCall;
  let quotes = emptyCall;
  let invoices: any = emptyDrill;
  let arRows: any = emptyDrill;
  let orderRows: any = emptyDrill;
  let quoteRows: any = emptyDrill;
  let returns: any = emptyReturns;
  if (mode === "core") {
    scorecard = await scorecardCall();
  } else if (mode === "slices") {
    [ar, orders, quotes, invoices, arRows, orderRows, quoteRows, returns] = await sliceCalls();
  } else {
    const loaded = await Promise.all([scorecardCall(), sliceCalls()] as const);
    scorecard = loaded[0];
    [ar, orders, quotes, invoices, arRows, orderRows, quoteRows, returns] = loaded[1];
  }
  const customers: { cust: string; name: string }[] = [];
  const selected = customer360ScorecardSelected(
    scorecard.data && scorecard.data.selected ? scorecard.data.selected : null,
    customer
  );
  const scorecardData = scorecard.data
    ? Object.assign({}, scorecard.data, {
        selected: selected,
        // 360 only needs selected + peer count. The scorecard picker is ~8k
        // {cust,name} rows; Demo overlay of that list is what made 360 cold
        // load time out while a tenant-admin scorecard call returned in ~1s.
        customers: [],
      })
    : scorecard.data;
  const cust = customer;
  const name = text((selected && selected.name) || customer);

  const invoiceRows = !invoices.error && Array.isArray(invoices.rows) ? invoices.rows : [];
  const invoiceAsOfs: unknown[] = [windowAsOf, invoices && invoices.asOf, scorecardData && (scorecardData.asOf || (scorecardData.windows && scorecardData.windows.asOf))];
  for (let i = 0; i < invoiceRows.length; i++) {
    invoiceAsOfs.push(invoiceRows[i].lastInvoice || invoiceRows[i].last_invoice || invoiceRows[i].invDate || invoiceRows[i].inv_date);
  }
  const asOf = pickAsOfStamp(invoiceAsOfs);
  const openArRows = !arRows.error && Array.isArray(arRows.rows) ? arRows.rows : [];
  const openOrderList = !orderRows.error && Array.isArray(orderRows.rows) ? orderRows.rows : [];
  const openQuoteList = !quoteRows.error && Array.isArray(quoteRows.rows) ? quoteRows.rows : [];

  const salesman = firstText(invoiceRows, ["salesman"]) || firstText(openArRows, ["salesman"]) || firstText(openOrderList, ["salesman"]);
  const branch = firstText(openArRows, ["branch"]) || firstText(openOrderList, ["branch"]);

  const catchDrill = function (e: any) {
    return { error: e && e.message ? String(e.message) : "Invoice drilldown failed" };
  };
  let ytdPeriodDrill: any = invoices;
  let lytdPeriodDrill: any = emptyDrill;
  if (mode === "core") {
    const dated = await Promise.all([
      loadInvoiceDrilldown(ytdTotalsReq).catch(catchDrill),
      loadInvoiceDrilldown(lytdInvoiceReq).catch(catchDrill),
    ]);
    ytdPeriodDrill = dated[0];
    lytdPeriodDrill = dated[1];
  } else if (mode !== "slices") {
    lytdPeriodDrill = await loadInvoiceDrilldown(lytdInvoiceReq).catch(catchDrill);
  }
  const salesCards = salesCardsFrom360Sources({
    period: period,
    selected: selected,
    ytdTotals: periodTotalsOf(ytdPeriodDrill),
    lytdTotals: periodTotalsOf(lytdPeriodDrill),
  });
  const ytd = salesCards.ytd;
  const lytd = salesCards.lytd;
  const gp = salesCards.gp;
  const growthPct = salesCards.growthPct;
  const gpPct = salesCards.gpPct;
  const arKpis = (ar.data && ar.data.kpis) || {};
  const orderKpis = (orders.data && orders.data.kpis) || {};
  const quoteKpis = (quotes.data && quotes.data.kpis) || {};
  const outstandingQuotes = outstandingQuoteTotals(quoteKpis);
  const aging = bucketSums(openArRows, "age", "balance", ["0-30", "31-60", "61-90", "91-150", "150+"]);
  const dueAging = bucketSums(openArRows, "dueBucket", "balance", ["Current", "1-30", "31-60", "61-90", "91-150", "150+"]);
  let agedAr = 0;
  for (let i = 0; i < aging.length; i++) {
    if (aging[i].label === "91-150" || aging[i].label === "150+") agedAr += aging[i].value;
  }
  const orderAging = Array.isArray(orders.data && orders.data.aging) ? orders.data.aging : [];
  let agedOpenOrders = 0;
  for (let i = 0; i < orderAging.length; i++) {
    const label = text(orderAging[i].label);
    if (label.indexOf("91") >= 0 || label.indexOf("150") >= 0 || label.indexOf("120") >= 0) {
      agedOpenOrders += num(orderAging[i].value);
    }
  }

  const invoiceHrefs = buildCustomer360InvoiceHrefs(filters, cust, period);
  const hrefs = {
    scorecard: dashHref("/executive-scorecards/customer", filters, { customer: cust }),
    invoices: invoiceHrefs.invoices,
    lytdInvoices: invoiceHrefs.lytdInvoices,
    ar: dashHref("/ar-ap-dash/open", filters, { customer: cust }),
    arOverdue: dashHref("/ar-ap-dash/open", filters, { customer: cust, overdue: "1" }),
    orders: dashHref("/open-order-dash/orders", filters, { customer: cust }),
    quotes: dashHref("/open-order-dash/quotes", filters, { customer: cust }),
    quotesExpiring: dashHref("/open-order-dash/quotes", filters, { customer: cust, expireDays: "14" }),
    returns: dashHref("/returns-dash/customers", filters, { customer: cust }),
  };

  if (selected && salesCards.growthPct != null) selected.growthPct = salesCards.growthPct;
  const digIn = scorecardData
    ? buildCustomerDigIn(scorecardData, {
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

  const scorecardLoad = !scorecard.ok ? "error" : "ready";
  const ytdFailed = !!(ytdPeriodDrill && ytdPeriodDrill.error);
  const ytdTotals = periodTotalsOf(ytdPeriodDrill);
  const lytdTotals = periodTotalsOf(lytdPeriodDrill);
  const hasSalesSource = !!(
    ytdTotals ||
    (selected && selected.ytd != null) ||
    (scorecard.ok && selected)
  );
  const salesLoad = hasSalesSource ? "ready" : ytdFailed || scorecardLoad === "error" ? "error" : "ready";
  const presented = presentCustomerScorecard({
    status: scorecardLoad,
    score: selected && selected.score != null ? Number(selected.score) : null,
    error: scorecard.error,
  });
  const salesPresented = presentCustomerSales({
    status: salesLoad,
    ytd: salesCards.ytd,
    lytd: salesCards.lytd,
  });
  const letter =
    presented.status === "scored" || presented.status === "unscored"
      ? { letter: presented.letter, label: presented.label }
      : { letter: "", label: "" };
  const snap: Customer360Snap = {
    name: displayCustomer || name || cust,
    cust: displayCustomer || cust,
    score: selected && selected.score != null ? Number(selected.score) : null,
    rank: selected && selected.rank != null ? Number(selected.rank) : null,
    peers: num(scorecardData && scorecardData.peers),
    letter: letter.letter,
    ytd: ytd,
    lytd: lytd,
    growthPct: growthPct,
    gp: gp,
    gpPct: gpPct,
    invoices: salesCards.invoices,
    arBalance: num(arKpis.balance),
    arOverdue: num(arKpis.overdueAmt),
    arOverduePct: num(arKpis.overduePct),
    arInvoices: num(arKpis.invoices),
    agedAr: agedAr,
    openOrders: num(orderKpis.orders),
    openOrderSales: num(orderKpis.sales),
    agedOpenOrders: agedOpenOrders,
    quoteCount: num(quoteKpis.quotes),
    quoteSales: num(quoteKpis.quoted),
    openQuoteCount: outstandingQuotes.count,
    openQuoteSales: outstandingQuotes.sales,
    quoteOpenPct: quoteKpis.openPct != null ? num(quoteKpis.openPct) : null,
    quoteExpiredPct: quoteKpis.expiredPct != null ? num(quoteKpis.expiredPct) : null,
    quoteFulfilledPct: quoteKpis.fulfilledPct != null ? num(quoteKpis.fulfilledPct) : null,
    hurt: hurt,
    help: help,
    hrefs: hrefs,
  };

  const rulesBrief: Customer360Brief =
    scorecardLoad === "error"
      ? { health: "", headline: "", drivers: [], risks: [], actions: [], followUps: [], text: "" }
      : buildCustomer360Brief(snap);
  const mike =
    mode === "slices" || opts.skipNarrative || scorecardLoad === "error"
      ? { brief: rulesBrief, source: scorecardLoad === "error" ? ("rules" as const) : ("skipped" as const) }
      : await polishBrief(opts.request, snap, rulesBrief);
  const sources: Customer360Source[] = defaultCustomer360Sources(hrefs);

  const errors: string[] = [];
  if (!scorecard.ok && scorecard.error) errors.push(scorecard.error);
  if (!ar.ok && ar.error) errors.push(ar.error);
  if (!orders.ok && orders.error) errors.push(orders.error);
  if (!quotes.ok && quotes.error) errors.push(quotes.error);
  if (invoices.error) errors.push(String(invoices.error));
  if (arRows.error) errors.push(String(arRows.error));

  const payload: any = {
    customers: customers,
    selectedCustomer: displayCustomer || cust,
    asOf: asOf,
    windows: { asOf: asOf },
    identity: {
      cust: displayCustomer || cust,
      name: displayCustomer || name || cust,
      salesman: salesman,
      branch: branch,
      letter: letter.letter,
      letterLabel: letter.label,
    },
    sales: {
      ytd: salesPresented.showZero ? salesCards.ytd : null,
      lytd: salesPresented.showZero ? salesCards.lytd : null,
      growth: salesPresented.showZero ? salesCards.growth : null,
      growthPct: salesPresented.showZero ? salesCards.growthPct : null,
      gp: salesPresented.showZero ? salesCards.gp : null,
      gpPct: salesCards.gpPct,
      invoices: salesCards.invoices,
      lytdInvoices: salesCards.lytdInvoices,
      lytdGp: salesCards.lytdGp,
      vsLabel: salesCards.vsLabel,
      currentKind: salesCards.currentKind,
      currentLabel: salesCards.currentLabel,
      priorLabel: salesCards.priorLabel,
      ytdStart: salesCards.ytdStart,
      ytdEnd: salesCards.ytdEnd,
      lytdStart: salesCards.lytdStart,
      lytdEnd: salesCards.lytdEnd,
      salesTitle: salesCards.salesTitle,
      priorSalesTitle: salesCards.priorSalesTitle,
      gpTitle: salesCards.gpTitle,
    },
    ar: sliceOf(
      ar.ok
        ? {
            kpis: arKpis,
            aging: aging,
            dueAging: dueAging,
            overdue: Array.isArray(ar.data && ar.data.overdue) ? ar.data.overdue : [],
          }
        : null,
      ar.error
    ),
    orders: sliceOf(
      orders.ok
        ? {
            kpis: orderKpis,
            status: Array.isArray(orders.data && orders.data.status) ? orders.data.status : [],
            aging: orderAging,
            recent: openOrderList.slice(0, 8).map(function (row: any) {
              if (!row || typeof row !== "object") return row;
              const next = Object.assign({}, row);
              const picked = pickDisplayDate(row, "ordDate");
              if (picked instanceof Date) next.ordDate = picked.toISOString();
              else if (picked != null && picked !== "") next.ordDate = picked;
              return next;
            }),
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
              conversion: Array.isArray(quotes.data && quotes.data.conversion) ? quotes.data.conversion : [],
            },
            clipOpenQuoteTable(openQuoteList, quoteRows && quoteRows.totals && quoteRows.totals.rows)
          )
        : null,
      quotes.error
    ),
    returns: sliceOf(returns.ok ? { kpis: returns.data && returns.data.kpis } : null, returns.ok ? "" : String(returns.error || "")),
    scorecard: scorecardData,
    scorecardLoad: scorecardLoad,
    scorecardError: !scorecard.ok ? String(scorecard.error || "Scorecard failed") : "",
    salesLoad: salesLoad,
    salesError: salesLoad === "error" ? String((ytdPeriodDrill && ytdPeriodDrill.error) || scorecard.error || "Sales failed") : "",
    digIn: digIn,
    hrefs: hrefs,
    sources: sources,
    mikeBrief: mike.brief,
    mikeSource: mike.source,
    errors: errors,
    error: undefined,
  };
  if (mode === "slices") {
    return {
      selectedCustomer: payload.selectedCustomer,
      asOf: asOf,
      windows: { asOf: asOf },
      ar: payload.ar,
      orders: payload.orders,
      invoices: payload.invoices,
      quotes: payload.quotes,
      returns: payload.returns,
      errors: payload.errors,
      partial: "slices",
    };
  }
  if (mode === "core") payload.partial = "core";
  return payload;
}
