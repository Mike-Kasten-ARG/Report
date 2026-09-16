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
import { buildCustomerDigIn } from "../scorecardDigIn";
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

export type Customer360Filters = {
  year: string;
  month: string;
  salesman: string;
  branch: string;
};

export type Customer360LoadOpts = Customer360Filters & {
  request: Request;
  companyTag: string | null;
  customer: string;
  skipNarrative?: boolean;
};

function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function text(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function filterParams(filters: Customer360Filters, extra?: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  if (filters.year && filters.year !== "all") params.set("year", filters.year);
  if (filters.month && filters.month !== "all") params.set("month", filters.month);
  if (filters.salesman && filters.salesman !== "all") params.set("salesman", filters.salesman);
  if (filters.branch && filters.branch !== "all") params.set("branch", filters.branch);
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

function scopedRequest(request: Request, path: string, filters: Customer360Filters, extra?: Record<string, string | undefined>) {
  const qs = filterParams(filters, extra).toString();
  return new Request("http://360.local" + path + (qs ? "?" + qs : ""), {
    headers: request.headers,
    method: "GET",
  });
}

async function callGet(
  handler: (req: Request) => Promise<Response>,
  request: Request,
  path: string,
  filters: Customer360Filters,
  extra?: Record<string, string | undefined>
) {
  try {
    const res = await handler(scopedRequest(request, path, filters, extra));
    const data = await res.json();
    if (!res.ok || (data && data.error)) {
      return { ok: false as const, error: String((data && data.error) || "Request failed"), data: null };
    }
    return { ok: true as const, error: "", data: data };
  } catch (e: any) {
    return { ok: false as const, error: e && e.message ? String(e.message) : "Request failed", data: null };
  }
}

function firstText(rows: any[], keys: string[]) {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] || {};
    for (let k = 0; k < keys.length; k++) {
      const value = text(row[keys[k]]);
      if (value && value !== "Unknown") return value;
    }
  }
  return "";
}

function bucketSums(rows: any[], key: string, amountKey: string, order: string[]) {
  const sums: Record<string, number> = {};
  for (let i = 0; i < order.length; i++) sums[order[i]] = 0;
  for (let i = 0; i < rows.length; i++) {
    const label = text(rows[i] && rows[i][key]) || "Unknown";
    const amt = num(rows[i] && rows[i][amountKey]);
    sums[label] = (sums[label] || 0) + amt;
  }
  const out: { label: string; value: number }[] = [];
  for (let i = 0; i < order.length; i++) {
    out.push({ label: order[i], value: sums[order[i]] || 0 });
  }
  const known: Record<string, boolean> = {};
  for (let i = 0; i < order.length; i++) known[order[i]] = true;
  const extras = Object.keys(sums);
  for (let i = 0; i < extras.length; i++) {
    if (!known[extras[i]] && sums[extras[i]]) out.push({ label: extras[i], value: sums[extras[i]] });
  }
  return out;
}

function openaiConfig(request: Request) {
  const oidc = request.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN || "";
  const directKey = process.env.OPENAI_API_KEY || process.env.OPENAI_KEY || "";
  const gatewayKey = process.env.AI_GATEWAY_API_KEY || "";
  const key = directKey || gatewayKey || oidc;
  const useGateway = !directKey;
  const base = (
    process.env.OPENAI_BASE_URL ||
    (useGateway ? "https://ai-gateway.vercel.sh/v1" : "https://api.openai.com/v1")
  ).replace(/\/$/, "");
  const model = process.env.OPENAI_MODEL || (useGateway ? "openai/gpt-4o-mini" : "gpt-4o-mini");
  return { key: key, url: base + "/chat/completions", model: model };
}

async function polishBrief(request: Request, snap: Customer360Snap, brief: Customer360Brief) {
  const cfg = openaiConfig(request);
  if (!cfg.key) return { brief: brief, source: "rules" as const };
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + cfg.key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: "You are Mike. Rewrite the supplied customer headline only. Do not invent metrics.",
          },
          { role: "user", content: customer360Prompt(snap, brief) },
        ],
      }),
    });
    const data = await res.json();
    const textValue = String(
      (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || ""
    ).trim();
    if (!res.ok || !textValue) return { brief: brief, source: "rules" as const };
    return { brief: polishCustomer360Brief(brief, textValue), source: "ai" as const };
  } catch {
    return { brief: brief, source: "rules" as const };
  }
}

function sliceOf<T>(value: T | null, error: string) {
  return { ok: !error, error: error, data: value };
}

export async function loadCustomer360(opts: Customer360LoadOpts) {
  const filters: Customer360Filters = {
    year: opts.year,
    month: opts.month,
    salesman: opts.salesman,
    branch: opts.branch,
  };
  const customer = text(opts.customer);
  const scorecardExtra = customer ? { customer: customer } : undefined;
  const scorecard = await callGet(
    getCustomerScorecard,
    opts.request,
    "/api/customer-scorecard",
    filters,
    scorecardExtra
  );
  const customers = Array.isArray(scorecard.data && scorecard.data.customers) ? scorecard.data.customers : [];
  const selected = scorecard.data && scorecard.data.selected ? scorecard.data.selected : null;
  const cust = text((selected && selected.cust) || customer);
  const name = text((selected && selected.name) || "");

  if (!cust) {
    return {
      customers: customers,
      selectedCustomer: "",
      identity: null,
      sales: null,
      ar: null,
      orders: null,
      invoices: null,
      quotes: null,
      returns: null,
      scorecard: scorecard.data,
      hrefs: {},
      sources: [],
      mikeBrief: null,
      mikeSource: "rules",
      errors: scorecard.ok ? [] : [scorecard.error],
    };
  }

  const invoiceReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "invoice",
    metric: "invoices",
    cust: cust,
    pageSize: "8",
  });
  const arRowsReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "ar-open",
    customer: cust,
    pageSize: "100",
  });
  const orderRowsReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "orders",
    customer: cust,
    pageSize: "8",
  });
  const quoteRowsReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "quotes",
    metric: "quoteOpen",
    customer: cust,
    pageSize: "8",
  });

  const [ar, orders, quotes, invoices, arRows, orderRows, quoteRows, returns] = await Promise.all([
    callGet(getArOpen, opts.request, "/api/ar/open", filters, { customer: cust }),
    callGet(getOpenOrders, opts.request, "/api/open-orders", filters, { customer: cust }),
    callGet(getQuotes, opts.request, "/api/quotes", filters, { customer: cust }),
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
        const q = Object.assign({}, parseReturnsQuery(scopedRequest(opts.request, "/api/returns/overview", filters, { customer: cust })), {
          companyTag: opts.companyTag,
        });
        return { ok: true, data: await loadReturnsOverview(q) };
      } catch (e: any) {
        return { ok: false, error: e && e.message ? String(e.message) : "Returns failed", data: null };
      }
    })(),
  ]);

  const invoiceRows = !invoices.error && Array.isArray(invoices.rows) ? invoices.rows : [];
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

  const digIn = scorecard.data
    ? buildCustomerDigIn(scorecard.data, {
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
    peers: num(scorecard.data && scorecard.data.peers),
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
  const mike = opts.skipNarrative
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

  return {
    customers: customers,
    selectedCustomer: cust,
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
      vsLabel: text(scorecard.data && scorecard.data.vsLabel) || "LYTD",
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
    scorecard: scorecard.data,
    digIn: digIn,
    hrefs: hrefs,
    sources: sources,
    mikeBrief: mike.brief,
    mikeSource: mike.source,
    errors: errors,
  };
}
