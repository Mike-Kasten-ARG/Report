import { formatMoney } from "./format/display";
import { CUSTOMER_SCORE_METRICS, type CustomerScoreMetricId } from "./customerScorecard";
import { SALES_SCORE_METRICS, type SalesScoreMetricId } from "./salesScorecard";
import {
  SALESPERSON_SCORE_METRICS,
  type SalespersonScoreMetricId,
} from "./salespersonScorecard";
import { VENDOR_SCORE_METRICS, type VendorScoreMetricId } from "./vendorScorecard";

export type ScorecardKind = "Sales" | "Customer" | "Vendor" | "Salesperson";

export type ScorecardHrefFilters = {
  year?: string;
  month?: string;
  salesman?: string;
  branch?: string;
  productLine?: string;
  priceGroup?: string;
  tenant?: string;
  tenantId?: string;
  companyTag?: string;
};

export type DigInDriver = {
  id: string;
  name: string;
  short: string;
  kind: "help" | "hurt";
  contribution: number;
  delta: number;
  scoreLabel: string;
  detail: string;
};

export type DigInMover = {
  id: string;
  name: string;
  label: string;
  direction: "up" | "down";
};

export type DigInLink = {
  label: string;
  href: string;
};

export type DigInLookback = {
  delta: number | null;
  label: string;
};

export function emptyDigIn(kind: ScorecardKind, filters: ScorecardHrefFilters): DigInModel {
  return {
    title: kind + " — Dig in",
    kind: kind,
    subtitle: "Why this score",
    letter: "",
    score: null,
    vsLabel: "",
    windowLabel: "",
    lookback: null,
    summary: "",
    driversHurt: [],
    driversHelp: [],
    movers: [],
    links: linksFor(kind, filters, ""),
  };
}

export function scorecardApiSuffix(filters: ScorecardHrefFilters, weightQs?: string) {
  const params = new URLSearchParams();
  setParam(params, "year", filters.year);
  setParam(params, "month", filters.month);
  setParam(params, "salesman", filters.salesman);
  setParam(params, "branch", filters.branch);
  setParam(params, "productLine", filters.productLine);
  setParam(params, "priceGroup", filters.priceGroup);
  setParam(params, "tenant", filters.tenant || filters.tenantId || filters.companyTag);
  if (weightQs) {
    const parts = weightQs.split("&");
    for (let i = 0; i < parts.length; i++) {
      const pair = parts[i].split("=");
      if (pair[0]) params.set(decodeURIComponent(pair[0]), decodeURIComponent(pair[1] || ""));
    }
  }
  const qs = params.toString();
  return qs ? "?" + qs : "";
}

function linksFor(kind: ScorecardKind, filters: ScorecardHrefFilters, extraId: string): DigInLink[] {
  if (kind === "Customer") {
    return [
      {
        label: "Invoice invoices",
        href: scorecardHref("/invoice-dash/drilldown", filters, { metric: "invoices", cust: extraId }),
      },
      { label: "Invoice overview", href: scorecardHref("/invoice-dash/overview", filters) },
      { label: "Returns by customer", href: scorecardHref("/returns-dash/customers", filters, { customer: extraId }) },
      { label: "Return lines", href: scorecardHref("/returns-dash/lines", filters, { customer: extraId }) },
      { label: "Open AR", href: scorecardHref("/ar-ap-dash/open", filters, { customer: extraId }) },
    ];
  }
  if (kind === "Vendor") {
    return [
      { label: "Purchasing vendors", href: scorecardHref("/purchasing-dash/vendors", filters, { vendor: extraId }) },
      { label: "Late inbound", href: scorecardHref("/purchasing-dash/late-inbound", filters, { vendor: extraId }) },
      { label: "Invoice product mix", href: scorecardHref("/invoice-dash/top-products", filters, { vendor: extraId }) },
      {
        label: "Invoice lines",
        href: scorecardHref("/invoice-dash/drilldown", filters, { metric: "lines", vendor: extraId }),
      },
      { label: "Returns overview", href: scorecardHref("/returns-dash/overview", filters) },
    ];
  }
  if (kind === "Salesperson") {
    const salesman = extraId || filters.salesman || "";
    const scoped = salesman ? { ...filters, salesman: salesman } : filters;
    return [
      { label: "Invoice overview", href: scorecardHref("/invoice-dash/overview", scoped) },
      { label: "Margin report", href: scorecardHref("/invoice-dash/margin", scoped) },
      { label: "Invoice detail", href: scorecardHref("/invoice-dash/detail", scoped) },
      { label: "Salesman 360", href: scorecardHref("/mikes-360/salesman", scoped) },
      { label: "Top products / customers", href: scorecardHref("/invoice-dash/top-products", scoped) },
    ];
  }
  return [
    { label: "Invoice overview", href: scorecardHref("/invoice-dash/overview", filters) },
    { label: "Margin report", href: scorecardHref("/invoice-dash/margin", filters) },
    { label: "Invoice detail", href: scorecardHref("/invoice-dash/detail", filters) },
    { label: "Returns overview", href: scorecardHref("/returns-dash/overview", filters) },
    { label: "Top products / customers", href: scorecardHref("/invoice-dash/top-products", filters) },
  ];
}

export type DigInModel = {
  title: string;
  kind: ScorecardKind;
  subtitle: string;
  letter: string;
  score: number | null;
  vsLabel: string;
  windowLabel: string;
  lookback: DigInLookback | null;
  summary: string;
  driversHurt: DigInDriver[];
  driversHelp: DigInDriver[];
  movers: DigInMover[];
  links: DigInLink[];
};

type WeightedRow = {
  id: string;
  name: string;
  short: string;
  contribution: number;
  effectiveWeight: number;
  missing: boolean;
  scoreLabel: string;
  detail: string;
  yoyPct: number | null;
};

function compactMoney(n: number) {
  return formatMoney(n, { compact: true, empty: "$0" });
}

function signedPct(value: number, unit: string) {
  const sign = value > 0 ? "+" : "";
  return sign + value.toFixed(1) + unit;
}

function signedPts(value: number) {
  return signedPct(value, " pts");
}

function finiteNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

function joinNames(items: { short: string }[]) {
  if (!items.length) return "";
  let out = items[0].short;
  for (let i = 1; i < items.length; i++) {
    out += i === items.length - 1 ? " and " + items[i].short : ", " + items[i].short;
  }
  return out;
}

function setParam(params: URLSearchParams, key: string, value?: string | null) {
  if (value == null) return;
  const text = String(value).trim();
  if (!text || text === "all") return;
  params.set(key, text);
}

/** Client-safe query builder. Do not import dashHref from client pages. */
export function scorecardHref(
  path: string,
  filters?: ScorecardHrefFilters | null,
  extra?: Record<string, string | null | undefined>
) {
  const params = new URLSearchParams();
  if (filters) {
    setParam(params, "year", filters.year);
    setParam(params, "month", filters.month);
    setParam(params, "salesman", filters.salesman);
    setParam(params, "branch", filters.branch);
    setParam(params, "productLine", filters.productLine);
    setParam(params, "priceGroup", filters.priceGroup);
    setParam(params, "tenant", filters.tenant || filters.tenantId || filters.companyTag);
  }
  if (extra) {
    const keys = Object.keys(extra);
    for (let i = 0; i < keys.length; i++) {
      setParam(params, keys[i], extra[keys[i]]);
    }
  }
  const qs = params.toString();
  return qs ? path + "?" + qs : path;
}

function contributionDelta(contribution: number, effectiveWeight: number) {
  const expected = (50 * effectiveWeight) / 100;
  return contribution - expected;
}

function pickDrivers(rows: WeightedRow[]) {
  const scored: DigInDriver[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.missing) continue;
    const delta = contributionDelta(row.contribution, row.effectiveWeight);
    if (!Number.isFinite(delta) || delta === 0) continue;
    scored.push({
      id: row.id,
      name: row.name,
      short: row.short,
      kind: delta < 0 ? "hurt" : "help",
      contribution: row.contribution,
      delta: delta,
      scoreLabel: row.scoreLabel,
      detail: row.detail,
    });
  }
  const hurt: DigInDriver[] = [];
  const help: DigInDriver[] = [];
  for (let i = 0; i < scored.length; i++) {
    if (scored[i].kind === "hurt") hurt.push(scored[i]);
    else help.push(scored[i]);
  }
  hurt.sort(function (a, b) {
    return a.delta - b.delta;
  });
  help.sort(function (a, b) {
    return b.delta - a.delta;
  });
  return {
    hurt: hurt.slice(0, 3),
    help: help.slice(0, 2),
  };
}

function pushMover(list: DigInMover[], mover: DigInMover | null) {
  if (!mover) return;
  list.push(mover);
}

function scoreMover(id: string, name: string, delta: number | null, label: string): DigInMover | null {
  if (delta == null || !Number.isFinite(delta)) return null;
  return {
    id: id,
    name: name,
    label: signedPts(delta) + " " + label,
    direction: delta >= 0 ? "up" : "down",
  };
}

function yoyMover(id: string, name: string, yoyPct: number | null, unit: string, vsLabel: string): DigInMover | null {
  if (yoyPct == null || !Number.isFinite(yoyPct)) return null;
  return {
    id: id,
    name: name,
    label: signedPct(yoyPct, unit) + (vsLabel ? " vs " + vsLabel : ""),
    direction: yoyPct >= 0 ? "up" : "down",
  };
}

function biggestYoyMovers(rows: WeightedRow[], vsLabel: string, limit: number) {
  const withYoy: WeightedRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].missing) continue;
    if (rows[i].yoyPct == null || !Number.isFinite(rows[i].yoyPct as number)) continue;
    withYoy.push(rows[i]);
  }
  withYoy.sort(function (a, b) {
    return Math.abs(b.yoyPct as number) - Math.abs(a.yoyPct as number);
  });
  const movers: DigInMover[] = [];
  const max = Math.min(limit, withYoy.length);
  for (let i = 0; i < max; i++) {
    const row = withYoy[i];
    const unit = row.id === "gpPct" ? " pts" : "%";
    const mover = yoyMover(row.id, row.name, row.yoyPct, unit, vsLabel);
    pushMover(movers, mover);
  }
  return movers;
}

function buildSummary(scoreLine: string, hurt: DigInDriver[], help: DigInDriver[]) {
  const parts: string[] = [scoreLine];
  if (hurt.length) {
    parts.push("Dragged most by " + joinNames(hurt));
  }
  if (help.length) {
    parts.push("Lifted most by " + joinNames(help));
  }
  if (!hurt.length && !help.length) {
    parts.push("No single weighted metric stands out versus a 50 baseline in this mix");
  }
  return parts.join(". ") + ".";
}

function lookbackFromData(data: any, lookback?: DigInLookback | null): DigInLookback | null {
  if (lookback && (lookback.delta != null || lookback.label)) return lookback;
  const mom = data && data.mom ? finiteNumber(data.mom.delta) : null;
  if (mom == null) return null;
  return { delta: mom, label: "vs last month" };
}

export function buildSalesDigIn(
  data: any,
  filters: ScorecardHrefFilters,
  lookback?: DigInLookback | null
): DigInModel | null {
  if (!data || data.error) return null;
  const metrics = data.metrics || {};
  const vsLabel = data.vsLabel ? String(data.vsLabel) : "last year";
  const rows: WeightedRow[] = [];
  for (let i = 0; i < SALES_SCORE_METRICS.length; i++) {
    const meta = SALES_SCORE_METRICS[i];
    const id = meta.id as SalesScoreMetricId;
    const row = metrics[id];
    const yoyPct = row ? finiteNumber(row.yoyPct) : null;
    const score = row ? finiteNumber(row.score) : null;
    let yoyLabel = "—";
    if (yoyPct != null) {
      yoyLabel = signedPct(yoyPct, id === "gpPct" ? " pts" : "%") + " vs " + vsLabel;
    }
    rows.push({
      id: id,
      name: meta.name,
      short: meta.short,
      contribution: row && !row.missing ? Number(row.contribution) || 0 : 0,
      effectiveWeight: row ? Number(row.effectiveWeight) || 0 : 0,
      missing: !row || row.missing,
      scoreLabel: score == null ? "—" : score.toFixed(1) + " / 100",
      detail: yoyLabel,
      yoyPct: yoyPct,
    });
  }
  const picked = pickDrivers(rows);
  const score = finiteNumber(data.score);
  const letter = data.grade ? String(data.grade) : "—";
  const scoreLine =
    "Sales is " +
    letter +
    (score == null ? "" : " (" + score.toFixed(1) + " / 100)") +
    " versus " +
    vsLabel;
  const movers: DigInMover[] = [];
  pushMover(movers, scoreMover("mom", "Overall score", data.mom ? finiteNumber(data.mom.delta) : null, "vs last month"));
  pushMover(
    movers,
    scoreMover("six", "Overall score", data.six ? finiteNumber(data.six.delta) : null, "vs 6 months ago")
  );
  const yoyMovers = biggestYoyMovers(rows, vsLabel, 3);
  for (let i = 0; i < yoyMovers.length; i++) movers.push(yoyMovers[i]);

  const windowLabel =
    (data.ytdStart || "—") + " → " + (data.ytdEnd || "—") + " vs " + (data.lytdStart || "—") + " → " + (data.lytdEnd || "—");

  return {
    title: "Sales — Dig in",
    kind: "Sales",
    subtitle: data.gradeLabel ? String(data.gradeLabel) : "Why this score",
    letter: letter,
    score: score,
    vsLabel: vsLabel,
    windowLabel: windowLabel,
    lookback: lookbackFromData(data, lookback || null),
    summary: buildSummary(scoreLine, picked.hurt, picked.help),
    driversHurt: picked.hurt,
    driversHelp: picked.help,
    movers: movers,
    links: linksFor("Sales", filters, ""),
  };
}

function peerDetail(percentile: number | null, peers: number | null, rawLabel: string) {
  const bits: string[] = [];
  if (percentile != null) bits.push(percentile.toFixed(1) + " percentile");
  if (peers != null && peers > 0) bits.push(peers + " peers");
  if (rawLabel) bits.push(rawLabel);
  return bits.join(" · ");
}

export function buildCustomerDigIn(
  data: any,
  filters: ScorecardHrefFilters,
  lookback?: DigInLookback | null
): DigInModel | null {
  const selected = data && data.selected;
  if (!selected) return null;
  const metrics = selected.metrics || {};
  const vsLabel = data.vsLabel ? String(data.vsLabel) : "last year";
  const growthPct = finiteNumber(selected.growthPct);
  const rows: WeightedRow[] = [];
  for (let i = 0; i < CUSTOMER_SCORE_METRICS.length; i++) {
    const meta = CUSTOMER_SCORE_METRICS[i];
    const id = meta.id as CustomerScoreMetricId;
    const row = metrics[id];
    const percentile = row ? finiteNumber(row.percentile) : null;
    const raw = row ? finiteNumber(row.raw) : null;
    let rawLabel = "";
    if (id === "sales" && raw != null) rawLabel = compactMoney(raw);
    else if (id === "growth" && growthPct != null) rawLabel = signedPct(growthPct, "%") + " vs " + vsLabel;
    else if (id === "growth" && raw != null) rawLabel = compactMoney(raw);
    else if (raw != null) rawLabel = raw.toFixed(1) + "%";
    rows.push({
      id: id,
      name: meta.name,
      short: meta.short,
      contribution: row && !row.missing ? Number(row.contribution) || 0 : 0,
      effectiveWeight: row ? Number(row.effectiveWeight) || 0 : 0,
      missing: !row || row.missing,
      scoreLabel: percentile == null ? "—" : percentile.toFixed(1) + " / 100",
      detail: peerDetail(percentile, row ? Number(row.peers) || 0 : 0, rawLabel),
      yoyPct: id === "growth" ? growthPct : null,
    });
  }
  const picked = pickDrivers(rows);
  const score = finiteNumber(selected.score);
  const rank = selected.rank ? String(selected.rank) : "—";
  const name = selected.name ? String(selected.name) : "This customer";
  const scoreLine =
    name +
    " is " +
    (score == null ? "unscored" : score.toFixed(1) + " / 100") +
    ", rank " +
    rank;
  const movers: DigInMover[] = [];
  pushMover(movers, scoreMover("mom", "Overall score", data.mom ? finiteNumber(data.mom.delta) : null, "vs last month"));
  pushMover(
    movers,
    scoreMover("six", "Overall score", data.six ? finiteNumber(data.six.delta) : null, "vs 6 months ago")
  );
  pushMover(movers, yoyMover("growth", "Year-over-year growth", growthPct, "%", vsLabel));
  const cust = selected.cust ? String(selected.cust) : "";
  return {
    title: "Customer — Dig in",
    kind: "Customer",
    subtitle: name,
    letter: "",
    score: score,
    vsLabel: vsLabel,
    windowLabel: vsLabel ? "Growth vs " + vsLabel : "",
    lookback: lookbackFromData(data, lookback || null),
    summary: buildSummary(scoreLine, picked.hurt, picked.help),
    driversHurt: picked.hurt,
    driversHelp: picked.help,
    movers: movers,
    links: linksFor("Customer", filters, cust),
  };
}

export function buildVendorDigIn(
  data: any,
  filters: ScorecardHrefFilters,
  lookback?: DigInLookback | null
): DigInModel | null {
  const selected = data && data.selected;
  if (!selected) return null;
  const metrics = selected.metrics || {};
  const vsLabel = data.vsLabel ? String(data.vsLabel) : "last year";
  const growthPct = finiteNumber(selected.growthPct);
  const rows: WeightedRow[] = [];
  for (let i = 0; i < VENDOR_SCORE_METRICS.length; i++) {
    const meta = VENDOR_SCORE_METRICS[i];
    const id = meta.id as VendorScoreMetricId;
    const row = metrics[id];
    const percentile = row ? finiteNumber(row.percentile) : null;
    const raw = row ? finiteNumber(row.raw) : null;
    let rawLabel = "";
    if (id === "sales" && raw != null) rawLabel = compactMoney(raw);
    else if (id === "growth" && growthPct != null) rawLabel = signedPct(growthPct, "%") + " vs " + vsLabel;
    else if (id === "growth" && raw != null) rawLabel = compactMoney(raw);
    else if (raw != null) rawLabel = raw.toFixed(1) + "%";
    rows.push({
      id: id,
      name: meta.name,
      short: meta.short,
      contribution: row && !row.missing ? Number(row.contribution) || 0 : 0,
      effectiveWeight: row ? Number(row.effectiveWeight) || 0 : 0,
      missing: !row || row.missing,
      scoreLabel: percentile == null ? "—" : percentile.toFixed(1) + " / 100",
      detail: peerDetail(percentile, row ? Number(row.peers) || 0 : 0, rawLabel),
      yoyPct: id === "growth" ? growthPct : null,
    });
  }
  const picked = pickDrivers(rows);
  const score = finiteNumber(selected.score);
  const rank = selected.rank ? String(selected.rank) : "—";
  const name = selected.name ? String(selected.name) : "This vendor";
  const scoreLine =
    name +
    " is " +
    (score == null ? "unscored" : score.toFixed(1) + " / 100") +
    ", rank " +
    rank;
  const movers: DigInMover[] = [];
  pushMover(movers, scoreMover("mom", "Overall score", data.mom ? finiteNumber(data.mom.delta) : null, "vs last month"));
  pushMover(
    movers,
    scoreMover("six", "Overall score", data.six ? finiteNumber(data.six.delta) : null, "vs 6 months ago")
  );
  pushMover(movers, yoyMover("growth", "Year-over-year growth", growthPct, "%", vsLabel));
  const vendor = selected.vendor ? String(selected.vendor) : "";
  return {
    title: "Vendor — Dig in",
    kind: "Vendor",
    subtitle: name,
    letter: "",
    score: score,
    vsLabel: vsLabel,
    windowLabel: vsLabel ? "Growth vs " + vsLabel : "",
    lookback: lookbackFromData(data, lookback || null),
    summary: buildSummary(scoreLine, picked.hurt, picked.help),
    driversHurt: picked.hurt,
    driversHelp: picked.help,
    movers: movers,
    links: linksFor("Vendor", filters, vendor),
  };
}

export function buildSalespersonDigIn(
  data: any,
  filters: ScorecardHrefFilters,
  lookback?: DigInLookback | null
): DigInModel | null {
  const selected = data && data.selected;
  if (!selected) return null;
  const metrics = selected.metrics || {};
  const vsLabel = data.vsLabel ? String(data.vsLabel) : "last year";
  const growthPct = finiteNumber(selected.growthPct);
  const rows: WeightedRow[] = [];
  for (let i = 0; i < SALESPERSON_SCORE_METRICS.length; i++) {
    const meta = SALESPERSON_SCORE_METRICS[i];
    const id = meta.id as SalespersonScoreMetricId;
    const row = metrics[id];
    const percentile = row ? finiteNumber(row.percentile) : null;
    const raw = row ? finiteNumber(row.raw) : null;
    let rawLabel = "";
    if ((id === "sales" || id === "gp") && raw != null) rawLabel = compactMoney(raw);
    else if (id === "growth" && growthPct != null) rawLabel = signedPct(growthPct, "%") + " vs " + vsLabel;
    else if (id === "growth" && raw != null) rawLabel = compactMoney(raw);
    else if (id === "invoices" && raw != null) rawLabel = Math.round(raw).toLocaleString("en-US") + " invoices";
    else if (id === "gpPct" && raw != null) rawLabel = raw.toFixed(1) + "%";
    rows.push({
      id: id,
      name: meta.name,
      short: meta.short,
      contribution: row && !row.missing ? Number(row.contribution) || 0 : 0,
      effectiveWeight: row ? Number(row.effectiveWeight) || 0 : 0,
      missing: !row || row.missing,
      scoreLabel: percentile == null ? "—" : percentile.toFixed(1) + " / 100",
      detail: peerDetail(percentile, row ? Number(row.peers) || 0 : 0, rawLabel),
      yoyPct: id === "growth" ? growthPct : null,
    });
  }
  const picked = pickDrivers(rows);
  const score = finiteNumber(selected.score);
  const rank = selected.rank ? String(selected.rank) : "—";
  const name = selected.name ? String(selected.name) : "This salesperson";
  const scoreLine =
    name +
    " is " +
    (score == null ? "unscored" : score.toFixed(1) + " / 100") +
    ", rank " +
    rank;
  const movers: DigInMover[] = [];
  pushMover(movers, scoreMover("mom", "Overall score", data.mom ? finiteNumber(data.mom.delta) : null, "vs last month"));
  pushMover(
    movers,
    scoreMover("six", "Overall score", data.six ? finiteNumber(data.six.delta) : null, "vs 6 months ago")
  );
  pushMover(movers, yoyMover("growth", "Year-over-year growth", growthPct, "%", vsLabel));
  const salesman = selected.salesman ? String(selected.salesman) : "";
  return {
    title: "Salesperson — Dig in",
    kind: "Salesperson",
    subtitle: name,
    letter: "",
    score: score,
    vsLabel: vsLabel,
    windowLabel: vsLabel ? "Growth vs " + vsLabel : "",
    lookback: lookbackFromData(data, lookback || null),
    summary: buildSummary(scoreLine, picked.hurt, picked.help),
    driversHurt: picked.hurt,
    driversHelp: picked.help,
    movers: movers,
    links: linksFor("Salesperson", filters, salesman),
  };
}
