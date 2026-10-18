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
import { buildCustomerDigIn } from "../scorecardDigIn";
import {
  bucketSums,
  callGet,
  firstText,
  num,
  polish360Headline,
  scopedRequest,
  sliceOf,
  text,
  type Mikes360Filters,
  type Mikes360LoadMode,
} from "./assemble";
import { pickAsOfStamp } from "../format/display";
import { ytdLytdWindow } from "../years";
import {
  buildCustomer360Brief,
  customer360Prompt,
  customerLetterGrade,
  defaultCustomer360Sources,
  polishCustomer360Brief,
  type Customer360Brief,
  type Customer360Snap,
  type Customer360Source,
} from "./customerBrief";

export type Customer360Filters = Mikes360Filters;

export type Customer360LoadOpts = Customer360Filters & {
  request: Request;
  companyTag: string | null;
  customer: string;
  skipNarrative?: boolean;
  mode?: Mikes360LoadMode;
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
  const filters: Customer360Filters = {
    year: opts.year,
    month: opts.month,
    salesman: opts.salesman,
    branch: opts.branch,
  };
  const customer = text(opts.customer);
  const mode: Mikes360LoadMode = opts.mode === "core" || opts.mode === "slices" ? opts.mode : "full";
  const yearNum = parseInt(String(opts.year || ""), 10);
  const monthNum = parseInt(String(opts.month || ""), 10);
  const windowAsOf = ytdLytdWindow(
    Number.isInteger(yearNum) && yearNum >= 1900 ? yearNum : null,
    Number.isInteger(monthNum) && monthNum >= 1 && monthNum <= 12 ? monthNum : null
  ).ytdEnd;
  if (!customer) {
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
    pageSize: "8",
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
      loadInvoiceDrilldown(invoiceReq).catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Invoice drilldown failed" };
      }),
      loadArDrilldown(arRowsReq, "ar-open").catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "AR drilldown failed" };
      }),
      loadOpenOrderDrilldown(orderRowsReq, "orders").catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Open order drilldown failed" };
      }),
      loadOpenOrderDrilldown(quoteRowsReq, "quotes").catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Quote drilldown failed" };
      }),
      (async function () {
        try {
          const q = Object.assign(
            {},
            parseReturnsQuery(scopedRequest(opts.request, "/api/returns/overview", filters, { customer: customer })),
            { companyTag: opts.companyTag }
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
  const scorecardData = scorecard.data ? Object.assign({}, scorecard.data, { selected: selected }) : scorecard.data;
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

  const ytd = num(selected && selected.ytd);
  const lytd = num(selected && selected.lytd);
  const gp = num(selected && selected.gp);
  const growthPct = selected && selected.growthPct != null && Number.isFinite(Number(selected.growthPct)) ? Number(selected.growthPct) : null;
  const gpPct = ytd > 0 ? (gp / ytd) * 100 : null;
  const arKpis = (ar.data && ar.data.kpis) || {};
  const orderKpis = (orders.data && orders.data.kpis) || {};
  const quoteKpis = (quotes.data && quotes.data.kpis) || {};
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

  const hrefs = {
    scorecard: dashHref("/executive-scorecards/customer", filters, { customer: cust }),
    invoices: dashHref("/invoice-dash/drilldown", filters, { metric: "invoices", cust: cust }),
    ar: dashHref("/ar-ap-dash/open", filters, { customer: cust }),
    arOverdue: dashHref("/ar-ap-dash/open", filters, { customer: cust, overdue: "1" }),
    orders: dashHref("/open-order-dash/orders", filters, { customer: cust }),
    quotes: dashHref("/open-order-dash/quotes", filters, { customer: cust }),
    quotesExpiring: dashHref("/open-order-dash/quotes", filters, { customer: cust, expireDays: "14" }),
    returns: dashHref("/returns-dash/customers", filters, { customer: cust }),
  };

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

  const letter = customerLetterGrade(selected && selected.score != null ? Number(selected.score) : null);
  const snap: Customer360Snap = {
    name: name || cust,
    cust: cust,
    score: selected && selected.score != null ? Number(selected.score) : null,
    rank: selected && selected.rank != null ? Number(selected.rank) : null,
    peers: num(scorecardData && scorecardData.peers),
    letter: letter.letter,
    ytd: ytd,
    lytd: lytd,
    growthPct: growthPct,
    gp: gp,
    gpPct: gpPct,
    invoices: num(selected && selected.invoices),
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
    quoteOpenPct: quoteKpis.openPct != null ? num(quoteKpis.openPct) : null,
    quoteExpiredPct: quoteKpis.expiredPct != null ? num(quoteKpis.expiredPct) : null,
    quoteFulfilledPct: quoteKpis.fulfilledPct != null ? num(quoteKpis.fulfilledPct) : null,
    hurt: hurt,
    help: help,
    hrefs: hrefs,
  };

  const rulesBrief = buildCustomer360Brief(snap);
  const mike =
    mode === "slices" || opts.skipNarrative
      ? { brief: rulesBrief, source: "skipped" as const }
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
    selectedCustomer: cust,
    asOf: asOf,
    windows: { asOf: asOf },
    identity: {
      cust: cust,
      name: name || cust,
      salesman: salesman,
      branch: branch,
      letter: letter.letter,
      letterLabel: letter.label,
    },
    sales: {
      ytd: ytd,
      lytd: lytd,
      growth: num(selected && selected.growth),
      growthPct: growthPct,
      gp: gp,
      gpPct: gpPct,
      invoices: num(selected && selected.invoices),
      vsLabel: text(scorecardData && scorecardData.vsLabel) || "LYTD",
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
        ? {
            kpis: quoteKpis,
            conversion: Array.isArray(quotes.data && quotes.data.conversion) ? quotes.data.conversion : [],
            recent: openQuoteList.slice(0, 8),
          }
        : null,
      quotes.error
    ),
    returns: sliceOf(returns.ok ? { kpis: returns.data && returns.data.kpis } : null, returns.ok ? "" : String(returns.error || "")),
    scorecard: scorecardData,
    digIn: digIn,
    hrefs: hrefs,
    sources: sources,
    mikeBrief: mike.brief,
    mikeSource: mike.source,
    errors: errors,
    error: !scorecard.ok && scorecard.error ? scorecard.error : undefined,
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
