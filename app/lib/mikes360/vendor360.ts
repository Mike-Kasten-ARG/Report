// @ts-nocheck
import { GET as getVendorScorecard } from "../../api/vendor-scorecard/route";
import { GET as getApOpen } from "../../api/ap/open/route";
import { GET as getOpenPos } from "../../api/purchasing/open-pos/route";
import { GET as getReceipts } from "../../api/purchasing/receipts/route";
import { GET as getLateInbound } from "../../api/purchasing/late-inbound/route";
import { dashHref } from "../dashHref";
import { loadApDrilldown } from "../loadApDrilldown";
import { buildVendorDigIn } from "../scorecardDigIn";
import { listVendorsLite } from "./lists";
import {
  buildVendor360Brief,
  defaultVendor360Sources,
  polishVendor360Brief,
  vendor360Prompt,
  vendorLetterGrade,
  type Vendor360Brief,
  type Vendor360Snap,
  type Vendor360Source,
} from "./vendorBrief";
import type { SalesmanScope } from "../auth/salesmanFilter";
import { headersWithoutInternalBriefSecret } from "../auth/sessionTenant";
import { mikes360PublicError, polish360Headline, text, type Mikes360LoadMode } from "./assemble";
import { displayFilterLabel, incomingRequestLabel } from "../demo/incomingFilterLabel";
import { sessionDemoEnabled } from "../demo/session";
import { resolveScopedTenantTags, scopeTagOpts } from "../tenantScopeQuery";

export type Vendor360Filters = {
  year: string;
  month: string;
  salesman: string;
  branch: string;
  tenant?: string;
};

export type Vendor360LoadOpts = Vendor360Filters & {
  request: Request;
  companyTag: string | null;
  vendor: string;
  skipNarrative?: boolean;
  mode?: Mikes360LoadMode;
  salesmanScope?: SalesmanScope | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
};

function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function filterParams(filters: Vendor360Filters, extra?: Record<string, string | undefined>) {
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

function scopedRequest(request: Request, path: string, filters: Vendor360Filters, extra?: Record<string, string | undefined>) {
  const qs = filterParams(filters, extra).toString();
  return new Request("http://360.local" + path + (qs ? "?" + qs : ""), {
    headers: headersWithoutInternalBriefSecret(request.headers),
    method: "GET",
  });
}

async function callGet(
  handler: (req: Request) => Promise<Response>,
  request: Request,
  path: string,
  filters: Vendor360Filters,
  extra?: Record<string, string | undefined>
) {
  try {
    const res = await handler(scopedRequest(request, path, filters, extra));
    const data = await res.json();
    if (!res.ok || (data && data.error)) {
      const raw = String((data && data.error) || "Request failed");
      if (res.status >= 500) return { ok: false as const, error: mikes360PublicError(raw, path), data: null };
      return { ok: false as const, error: raw, data: null };
    }
    return { ok: true as const, error: "", data: data };
  } catch (e: unknown) {
    return { ok: false as const, error: mikes360PublicError(e, path), data: null };
  }
}

function metricRaw(metrics: any, id: string) {
  if (!metrics || !metrics[id]) return null;
  const raw = metrics[id].raw;
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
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

async function polishBrief(request: Request, snap: Vendor360Snap, brief: Vendor360Brief) {
  const polished = await polish360Headline(
    request,
    "You are Mike. Rewrite the supplied vendor headline only. Do not invent metrics.",
    vendor360Prompt(snap, brief)
  );
  if (!polished.text) return { brief: brief, source: "rules" as const };
  return { brief: polishVendor360Brief(brief, polished.text), source: polished.source };
}

function sliceOf<T>(value: T | null, error: string) {
  return { ok: !error, error: error, data: value };
}

export async function loadVendor360(opts: Vendor360LoadOpts) {
  resolveScopedTenantTags(scopeTagOpts(opts));
  const filters: Vendor360Filters = {
    year: opts.year,
    month: opts.month,
    salesman: opts.salesman,
    branch: opts.branch,
    tenant: text(opts.companyTag),
  };
  const vendor = text(opts.vendor);
  const incomingVendor = incomingRequestLabel(opts.request, "vendor");
  const demoMode = await sessionDemoEnabled();
  const displayVendor = demoMode ? displayFilterLabel(incomingVendor, vendor) : null;
  const mode: Mikes360LoadMode = opts.mode === "core" || opts.mode === "slices" ? opts.mode : "full";
  if (!vendor) {
    let vendors: { vendor: string; name: string }[] = [];
    let listError = "";
    try {
      vendors = await listVendorsLite(opts.request, opts.companyTag, opts.salesmanScope, opts.tenantScope);
    } catch (e: any) {
      listError = mikes360PublicError(e, "vendor360");
    }
    return {
      vendors: vendors,
      selectedVendor: "",
      identity: null,
      purchasing: null,
      ap: null,
      scorecard: null,
      hrefs: {},
      sources: [],
      mikeBrief: null,
      mikeSource: "rules",
      errors: listError ? [listError] : [],
      error: listError || undefined,
    };
  }

  try {
    await listVendorsLite(opts.request, opts.companyTag, opts.salesmanScope, opts.tenantScope);
  } catch {
    /* empty scope already denied above; list failure is non-fatal for detail */
  }

  const scorecardExtra = { vendor: vendor };
  const vendorKey = vendor;
  const purchasingExtra = { vendor: vendorKey };
  const apExtra = { vendor: vendorKey };
  const apRowsReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "ap-open",
    vendor: vendorKey,
    pageSize: "100",
  });
  const emptyCall = { ok: true as const, error: "", data: null };
  const emptyDrill = { rows: [] };
  const scorecardCall = function () {
    return callGet(getVendorScorecard, opts.request, "/api/vendor-scorecard", filters, scorecardExtra);
  };
  const sliceCalls = function () {
    return Promise.all([
      callGet(getOpenPos, opts.request, "/api/purchasing/open-pos", filters, purchasingExtra),
      callGet(getReceipts, opts.request, "/api/purchasing/receipts", filters, purchasingExtra),
      callGet(getLateInbound, opts.request, "/api/purchasing/late-inbound", filters, purchasingExtra),
      callGet(getApOpen, opts.request, "/api/ap/open", filters, apExtra),
      loadApDrilldown(apRowsReq, "ap-open").catch(function (e: any) {
        return { error: mikes360PublicError(e, "vendor360") };
      }),
    ]);
  };

  let scorecard = emptyCall;
  let openPos = emptyCall;
  let receipts = emptyCall;
  let lateInbound = emptyCall;
  let ap = emptyCall;
  let apRows: any = emptyDrill;
  if (mode === "core") {
    scorecard = await scorecardCall();
  } else if (mode === "slices") {
    [openPos, receipts, lateInbound, ap, apRows] = await sliceCalls();
  } else {
    const loaded = await Promise.all([scorecardCall(), sliceCalls()] as const);
    scorecard = loaded[0];
    [openPos, receipts, lateInbound, ap, apRows] = loaded[1];
  }
  const vendors: { vendor: string; name: string }[] = [];
  const selected = scorecard.data && scorecard.data.selected ? scorecard.data.selected : null;
  const name = text((selected && selected.name) || vendor);
  const purchasingMatch = null;
  const purchasingVendor = vendorKey;

  const openPoList = openPos.ok && Array.isArray(openPos.data && openPos.data.rows) ? openPos.data.rows : [];
  const receiptList = receipts.ok && Array.isArray(receipts.data && receipts.data.rows) ? receipts.data.rows : [];
  const lateList = lateInbound.ok && Array.isArray(lateInbound.data && lateInbound.data.rows) ? lateInbound.data.rows : [];
  const openApRows = !apRows.error && Array.isArray(apRows.rows) ? apRows.rows : [];

  const ytd = num(selected && selected.ytd);
  const lytd = num(selected && selected.lytd);
  const gp = num(selected && selected.ytdGp);
  const growthPct =
    selected && selected.growthPct != null && Number.isFinite(Number(selected.growthPct))
      ? Number(selected.growthPct)
      : null;
  const gpPct = ytd > 0 ? (gp / ytd) * 100 : null;
  const metrics = (selected && selected.metrics) || {};
  const fillPct = metricRaw(metrics, "fill");
  const returnPct = metricRaw(metrics, "returns");

  const openPoTotals = (openPos.data && openPos.data.totals) || {};
  const receiptKpis = (receipts.data && receipts.data.kpis) || {};
  const receiptFeedLoaded = !!(receipts.ok && receipts.data && receipts.data.receiptFeedLoaded === true);
  const lateTotals = (lateInbound.data && lateInbound.data.totals) || {};
  const apKpis = (ap.data && ap.data.kpis) || {};

  const openPoCount = num(openPoTotals.matching != null ? openPoTotals.matching : openPoList.length);
  const openPoValue = num(
    openPoTotals.openValue != null
      ? openPoTotals.openValue
      : purchasingMatch && purchasingMatch.openValue != null
        ? purchasingMatch.openValue
        : 0
  );
  const receiptsYtd = num(receiptKpis.ytdValue != null ? receiptKpis.ytdValue : purchasingMatch && purchasingMatch.receivedYtd);
  const receiptsYtdCount = num(receiptKpis.ytdCount);
  const lateCount = num(lateTotals.matching != null ? lateTotals.matching : lateList.length);
  const lateValue = num(lateTotals.openValue);
  const overdueOpens =
    purchasingMatch && purchasingMatch.overdueOpens != null ? num(purchasingMatch.overdueOpens) : null;

  const agingFromRows = bucketSums(openApRows, "age", "balance", ["0-30", "31-60", "61-90", "91-150", "150+"]);
  const dueAging = bucketSums(openApRows, "dueBucket", "balance", ["Current", "1-30", "31-60", "61-90", "91-150", "150+"]);
  const apiAging = Array.isArray(ap.data && ap.data.aging) ? ap.data.aging : [];
  const aging = openApRows.length ? agingFromRows : apiAging;
  let agedAp = 0;
  if (openApRows.length) {
    for (let i = 0; i < agingFromRows.length; i++) {
      if (agingFromRows[i].label === "91-150" || agingFromRows[i].label === "150+") agedAp += agingFromRows[i].value;
    }
  } else {
    for (let i = 0; i < apiAging.length; i++) {
      const label = text(apiAging[i].label);
      if (label.indexOf("91") >= 0 || label.indexOf("150") >= 0) agedAp += num(apiAging[i].value);
    }
  }

  const hrefs = {
    scorecard: dashHref("/executive-scorecards/vendor", filters, { vendor: vendorKey }),
    openPos: dashHref("/purchasing-dash/open-pos", filters, { vendor: purchasingVendor }),
    receipts: dashHref("/purchasing-dash/receipts", filters, { vendor: purchasingVendor }),
    lateInbound: dashHref("/purchasing-dash/late-inbound", filters, { vendor: purchasingVendor }),
    vendors: dashHref("/purchasing-dash/vendors", filters, { vendor: purchasingVendor }),
    ap: dashHref("/ar-ap-dash/ap-open", filters, { vendor: vendorKey }),
    apOverdue: dashHref("/ar-ap-dash/ap-open", filters, { vendor: vendorKey, overdue: "1" }),
  };

  const digIn = scorecard.data
    ? buildVendorDigIn(scorecard.data, {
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

  const letter = vendorLetterGrade(selected && selected.score != null ? Number(selected.score) : null);
  const snap: Vendor360Snap = {
    name: displayVendor || name || vendorKey,
    vendor: displayVendor || vendorKey,
    score: selected && selected.score != null ? Number(selected.score) : null,
    rank: selected && selected.rank != null ? Number(selected.rank) : null,
    peers: num(scorecard.data && scorecard.data.peers),
    letter: letter.letter,
    ytd: ytd,
    lytd: lytd,
    growthPct: growthPct,
    gp: gp,
    gpPct: gpPct,
    fillPct: fillPct,
    returnPct: returnPct,
    openPoCount: openPoCount,
    openPoValue: openPoValue,
    receiptsYtd: receiptsYtd,
    receiptsYtdCount: receiptsYtdCount,
    lateCount: lateCount,
    lateValue: lateValue,
    overdueOpens: overdueOpens,
    apBalance: num(apKpis.balance),
    apOverdue: num(apKpis.overdueAmt),
    apOverduePct: num(apKpis.overduePct),
    apInvoices: num(apKpis.invoices),
    agedAp: agedAp,
    hurt: hurt,
    help: help,
    hrefs: hrefs,
  };

  const rulesBrief = buildVendor360Brief(snap);
  const mike =
    mode === "slices" || opts.skipNarrative
      ? { brief: rulesBrief, source: "skipped" as const }
      : await polishBrief(opts.request, snap, rulesBrief);
  const sources: Vendor360Source[] = defaultVendor360Sources(hrefs);

  const errors: string[] = [];
  if (!scorecard.ok && scorecard.error) errors.push(scorecard.error);
  if (!openPos.ok && openPos.error) errors.push(openPos.error);
  if (!receipts.ok && receipts.error) errors.push(receipts.error);
  if (!lateInbound.ok && lateInbound.error) errors.push(lateInbound.error);
  if (!ap.ok && ap.error) errors.push(ap.error);
  if (apRows.error) errors.push(String(apRows.error));

  const payload: any = {
    vendors: vendors,
    selectedVendor: displayVendor || vendorKey,
    identity: {
      vendor: displayVendor || vendorKey,
      name: displayVendor || name || vendorKey,
      letter: letter.letter,
      letterLabel: letter.label,
    },
    sellThrough: {
      ytd: ytd,
      lytd: lytd,
      growth: num(selected && selected.growth),
      growthPct: growthPct,
      gp: gp,
      gpPct: gpPct,
      lines: num(selected && selected.lines),
      fillPct: fillPct,
      returnPct: returnPct,
      vsLabel: text(scorecard.data && scorecard.data.vsLabel) || "LYTD",
    },
    purchasing: sliceOf(
      {
        receiptFeedLoaded: receiptFeedLoaded,
        kpis: {
          openCount: openPoCount,
          openValue: openPoValue,
          receiptsYtd: receiptFeedLoaded ? receiptsYtd : null,
          receiptsYtdCount: receiptFeedLoaded ? receiptsYtdCount : null,
          lateCount: lateCount,
          lateValue: lateValue,
          overdueOpens: overdueOpens,
          orderedYtd: purchasingMatch && purchasingMatch.orderedYtd != null ? num(purchasingMatch.orderedYtd) : null,
          avgLeadDays: purchasingMatch && purchasingMatch.avgLeadDays != null ? num(purchasingMatch.avgLeadDays) : null,
        },
        openPos: openPoList.slice(0, 8),
        receipts: receiptList.slice(0, 8),
        late: lateList.slice(0, 8),
        monthly: Array.isArray(receipts.data && receipts.data.monthly) ? receipts.data.monthly : [],
      },
      [openPos.error, receipts.error, lateInbound.error].filter(Boolean).join(" · ")
    ),
    ap: sliceOf(
      ap.ok
        ? {
            kpis: apKpis,
            aging: aging,
            dueAging: dueAging,
            recent: openApRows.slice(0, 8),
          }
        : null,
      ap.error
    ),
    scorecard: scorecard.data,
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
      selectedVendor: payload.selectedVendor,
      purchasing: payload.purchasing,
      ap: payload.ap,
      errors: payload.errors,
      partial: "slices",
    };
  }
  if (mode === "core") {
    payload.purchasing = { ok: true, error: "", data: null, pending: true };
    payload.ap = { ok: true, error: "", data: null, pending: true };
    payload.partial = "core";
  }
  return payload;
}
