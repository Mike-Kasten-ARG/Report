import { formatSignedInt } from "../formatSigned";
import { formatValue, money } from "./format";

export type MetricCurrentFormat = "money" | "pct" | "count" | "number";
export type MetricChangeFormat = "pct" | "pts" | "count";

export type MetricUnitSpec = {
  id: string;
  label: string;
  short: string;
  current: MetricCurrentFormat;
  change: MetricChangeFormat;
};

/**
 * Unit catalog for scorecard / live-number metrics.
 * Current values keep their unit; YoY for rates is a point delta, not a ratio.
 */
const METRIC_UNITS: Record<string, MetricUnitSpec> = {
  sales: { id: "sales", label: "Sales dollars", short: "Sales $", current: "money", change: "pct" },
  gp: { id: "gp", label: "Gross profit dollars", short: "GP $", current: "money", change: "pct" },
  gpPct: { id: "gpPct", label: "Gross profit %", short: "GP%", current: "pct", change: "pts" },
  customers: { id: "customers", label: "Active customers", short: "Customers", current: "count", change: "pct" },
  avgInvoice: { id: "avgInvoice", label: "Average invoice", short: "Avg inv", current: "money", change: "pct" },
  invoices: { id: "invoices", label: "Invoice activity", short: "Invoices", current: "count", change: "pct" },
  growth: { id: "growth", label: "Year-over-year growth", short: "Growth", current: "pct", change: "pts" },
  onTime: { id: "onTime", label: "On-time payment", short: "Pay", current: "pct", change: "pts" },
  conversion: { id: "conversion", label: "Quote conversion", short: "Quotes", current: "pct", change: "pts" },
  fill: { id: "fill", label: "Fill rate", short: "Fill", current: "pct", change: "pts" },
  returns: { id: "returns", label: "Return health", short: "Returns", current: "pct", change: "pts" },
};

const UNIT_ALIASES: Record<string, string> = {
  gppct: "gpPct",
  margin: "gpPct",
  gppercent: "gpPct",
  grossprofitpct: "gpPct",
  grossprofitpercent: "gpPct",
  customercount: "customers",
  customercnt: "customers",
  activecustomers: "customers",
  avginvoice: "avgInvoice",
  avginv: "avgInvoice",
  invoicecount: "invoices",
  invoicecnt: "invoices",
  gpdollars: "gp",
  gpdollar: "gp",
  salesdollars: "sales",
};

function canonKey(value: unknown) {
  return String(value == null ? "" : value)
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "")
    .toLowerCase();
}

function specFromId(value: unknown): MetricUnitSpec | null {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return null;
  if (METRIC_UNITS[raw]) return METRIC_UNITS[raw];
  const aliased = UNIT_ALIASES[canonKey(raw)];
  return aliased && METRIC_UNITS[aliased] ? METRIC_UNITS[aliased] : null;
}

function specFromDeclaredFormat(row: Record<string, unknown>, id: string): MetricUnitSpec | null {
  const declared = canonKey(row.unit || row.format || row.kind);
  if (!declared) return null;
  const current: MetricCurrentFormat =
    declared === "money" || declared === "currency" || declared === "usd"
      ? "money"
      : declared === "int" || declared === "count" || declared === "integer"
        ? "count"
        : declared === "pct" || declared === "percent" || declared === "percentage"
          ? "pct"
          : declared === "pts" || declared === "points"
            ? "pct"
            : "number";
  const changeDeclared = canonKey(row.changeUnit || row.yoyUnit || row.deltaUnit);
  const change: MetricChangeFormat =
    changeDeclared === "pts" || changeDeclared === "points" || current === "pct"
      ? "pts"
      : current === "count"
        ? "pct"
        : changeDeclared === "count" || changeDeclared === "int"
          ? "count"
          : "pct";
  const label = String(row.name || row.short || id);
  return {
    id: id,
    label: label,
    short: String(row.short || label),
    current: current,
    change: change,
  };
}

function specFromName(id: string, name: string): MetricUnitSpec | null {
  const blob = canonKey(id + " " + name);
  if (!blob) return null;
  if (/(gppct|margin|gppercent)/.test(blob) || (/(percent|pct)/.test(blob) && /gp|margin|gross/.test(blob))) {
    return METRIC_UNITS.gpPct;
  }
  if (/customer/.test(blob) && !/sales|dollar|money/.test(blob)) return METRIC_UNITS.customers;
  if (/(invoicecount|invoices|tickets)/.test(blob) && !/avg|average|ticketsize/.test(blob)) {
    return METRIC_UNITS.invoices;
  }
  if (/avginv|avginvoice|ticketsize/.test(blob)) return METRIC_UNITS.avgInvoice;
  if (blob === "growth" || /yoygrowth/.test(blob)) return METRIC_UNITS.growth;
  if (/(fillrate|fill)/.test(blob) && !/dollar/.test(blob)) return METRIC_UNITS.fill;
  if (/return/.test(blob)) return METRIC_UNITS.returns;
  if (/ontime|payrate/.test(blob)) return METRIC_UNITS.onTime;
  if (/conversion|winrate/.test(blob)) return METRIC_UNITS.conversion;
  if (/(^gp$|gpdollar|grossprofit)/.test(blob) && !/pct|percent/.test(blob)) return METRIC_UNITS.gp;
  if (/(sales|revenue|dollars)/.test(blob) && !/pct|percent|customer/.test(blob)) return METRIC_UNITS.sales;
  if (/(percent|pct|rate|ratio)/.test(blob)) {
    return { id: id, label: name || id, short: name || id, current: "pct", change: "pts" };
  }
  if (/(count|qty|quantity|units|headcount|people)/.test(blob)) {
    return { id: id, label: name || id, short: name || id, current: "count", change: "pct" };
  }
  return null;
}

export function resolveMetricUnit(row: unknown, key?: string): MetricUnitSpec {
  const obj = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
  const id = String(obj.id || key || "").trim();
  const name = String(obj.name || obj.short || id || key || "");
  return (
    specFromId(obj.id) ||
    specFromId(key) ||
    specFromId(obj.short) ||
    specFromDeclaredFormat(obj, id || key || name) ||
    specFromName(id || key || name, name) || {
      id: id || key || name || "metric",
      label: name || id || key || "Metric",
      short: String(obj.short || name || id || key || "Metric"),
      current: "number",
      change: "pct",
    }
  );
}

export function formatMetricCurrent(value: unknown, spec: MetricUnitSpec) {
  if (spec.current === "money") return money(value);
  if (spec.current === "count") return formatSignedInt(value);
  if (spec.current === "pct") {
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    const already = !!METRIC_UNITS[spec.id] || Math.abs(n) > 1.5 || n === 0;
    const raw = already ? n : n * 100;
    return raw.toFixed(1) + "%";
  }
  return formatValue(value, "number");
}

export function formatMetricChange(value: unknown, spec: MetricUnitSpec) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  if (spec.change === "pts") {
    const sign = n > 0 ? "+" : n < 0 ? "−" : "";
    return sign + Math.abs(n).toFixed(1) + " pts";
  }
  if (spec.change === "count") return formatSignedInt(n);
  return formatValue(n, "pct");
}

export function formatScorecardMetricEntry(row: unknown, key?: string): { label: string; value: string } | null {
  if (!row || typeof row !== "object") return null;
  const obj = row as Record<string, unknown>;
  const spec = resolveMetricUnit(obj, key);
  const current = formatMetricCurrent(obj.current, spec);
  const yoy = obj.yoyPct;
  const change = yoy != null && Number.isFinite(Number(yoy)) ? formatMetricChange(yoy, spec) : "";
  return {
    label: spec.short,
    value: change ? current + "  " + change : current,
  };
}

export function scorecardMetricEntries(metrics: unknown, limit = 6): { label: string; value: string }[] {
  if (!metrics || typeof metrics !== "object") return [];
  const obj = metrics as Record<string, unknown>;
  const keys = Object.keys(obj);
  const out: { label: string; value: string }[] = [];
  for (let i = 0; i < keys.length && out.length < limit; i++) {
    const entry = formatScorecardMetricEntry(obj[keys[i]], keys[i]);
    if (entry) out.push(entry);
  }
  return out;
}
