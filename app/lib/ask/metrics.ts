/**
 * Catalog of Ask Mike figures. When a question requests more than one,
 * the planner keeps every needed tool and the composer states each figure
 * with its source — it never lets the salesman table replace the answer.
 */

import { formatDateISO, formatDays, formatMoneyCompact, formatMoneyExact, formatPct } from "../format/display";
import { isAskSalesBookQuestion } from "./period";

export const ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION =
  "What is YTD merchandise sales, and what percent of open AR is overdue?";
export const ASK_YTD_SALES_AND_INVENTORY_QUESTION = "What is YTD sales and inventory value?";
export const ASK_AR_VS_AP_QUESTION = "How much AR is overdue versus AP overdue?";
export const ASK_OPEN_PO_LATE_INBOUND_QUESTION = "How much is open on POs and which inbound is late?";
export const ASK_FILL_BACKORDER_QUESTION = "What is fill rate and the backorder picture?";

export const ASK_YTD_SALES_SOURCE_LABEL = "Sales by salesman";
export const ASK_AR_OPEN_SOURCE_LABEL = "AR Open";
export const ASK_AP_OPEN_SOURCE_LABEL = "AP Open";
export const ASK_INVENTORY_SOURCE_LABEL = "Inventory Overview";
export const ASK_INVENTORY_SHORTS_SOURCE_LABEL = "Inventory Shorts";
export const ASK_PURCHASING_SOURCE_LABEL = "Purchasing Overview";
export const ASK_LATE_INBOUND_SOURCE_LABEL = "Late inbound";
export const ASK_OPS_SOURCE_LABEL = "Operations Overview";
export const ASK_BACKORDERS_SOURCE_LABEL = "Backorders";

export const ASK_YTD_SALES_SOURCE_METRIC = "YTD merchandise sales";
export const ASK_AR_OVERDUE_SOURCE_METRIC = "% of open AR overdue";
export const ASK_AP_OVERDUE_SOURCE_METRIC = "open AP overdue";
export const ASK_INVENTORY_SOURCE_METRIC = "as-of inventory value";
export const ASK_INVENTORY_SHORTS_SOURCE_METRIC = "short $ / at-risk SKUs";
export const ASK_OPEN_PO_SOURCE_METRIC = "open PO $ / YTD ordered";
export const ASK_LATE_INBOUND_SOURCE_METRIC = "overdue open POs";
export const ASK_FILL_RATE_SOURCE_METRIC = "fill rate / backorder rate";
export const ASK_BACKORDERS_SOURCE_METRIC = "open backorder $";

export type AskMetricId =
  | "sales_book"
  | "ar_overdue"
  | "ap_overdue"
  | "inventory_value"
  | "inventory_shorts"
  | "open_po"
  | "late_inbound"
  | "fill_rate"
  | "backorders";

export type AskCitedLink = {
  label?: string | null;
  href?: string | null;
  metric?: string | null;
};

export type AskMetricExtractCtx = {
  question: string;
  salesData?: unknown;
  payloads: unknown[];
};

type AskMetricDef = {
  id: AskMetricId;
  tools: string[];
  sourceLabel: string;
  sourceMetric: string;
  match: (q: string) => boolean;
  isSource: (src: AskCitedLink) => boolean;
  isStep: (src: AskCitedLink) => boolean;
  extract: (ctx: AskMetricExtractCtx) => string;
};

function normQuestion(question: string) {
  return String(question || "")
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "'");
}

function finite(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function hrefPath(href: unknown) {
  return String(href || "")
    .split("?")[0]
    .replace(/\/$/, "");
}

function labelOf(src: AskCitedLink) {
  return String(src.label || "").toLowerCase();
}

function firstMatch<T extends AskCitedLink>(rows: T[], pred: (row: T) => boolean): T | null {
  for (let i = 0; i < rows.length; i++) {
    if (pred(rows[i])) return rows[i];
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function eachPayload(salesData: unknown, payloads: unknown[], fn: (row: Record<string, unknown>) => void) {
  const list = [salesData].concat(Array.isArray(payloads) ? payloads : []);
  for (let i = 0; i < list.length; i++) {
    const row = asRecord(list[i]);
    if (row) fn(row);
  }
}

function isSalesBookPayload(value: unknown) {
  const row = asRecord(value);
  if (!row) return false;
  if (row.ar || row.ap) return false;
  if (row.kpis && typeof row.kpis === "object" && !row.rows) return false;
  if (row.total == null || !Number.isFinite(Number(row.total))) return false;
  return true;
}

function salesRangeLabel(startDate: string, endDate: string) {
  if (!startDate || !endDate) return "";
  if (startDate === endDate) return formatDateISO(startDate, startDate);
  return formatDateISO(startDate, startDate) + "–" + formatDateISO(endDate, endDate);
}

function readSalesFigures(salesData: unknown, payloads: unknown[]) {
  let total: number | null = null;
  let period = "YTD";
  let startDate = "";
  let endDate = "";
  let seen = false;
  eachPayload(salesData, payloads, function (book) {
    if (!isSalesBookPayload(book)) return;
    seen = true;
    if (total == null) total = finite(book.total);
    if (!startDate) startDate = String(book.startDate || "");
    if (!endDate) endDate = String(book.endDate || "");
    const label = String(book.period || book.periodLabel || "");
    if (label) period = label;
  });
  return { seen: seen, total: total, period: period, startDate: startDate, endDate: endDate };
}

function takeOverdueKpis(kpis: unknown) {
  const row = asRecord(kpis);
  if (!row) return null;
  if (!("overduePct" in row) && !("overdueAmt" in row) && !("balance" in row)) return null;
  return {
    overduePct: finite(row.overduePct),
    overdueAmt: finite(row.overdueAmt),
    balance: finite(row.balance),
  };
}

function readSideOverdue(payloads: unknown[], side: "ar" | "ap") {
  let overduePct: number | null = null;
  let overdueAmt: number | null = null;
  let balance: number | null = null;
  let seen = false;
  const other = side === "ar" ? "ap" : "ar";
  const list = Array.isArray(payloads) ? payloads : [];

  function take(kpis: unknown) {
    const hit = takeOverdueKpis(kpis);
    if (!hit) return;
    seen = true;
    if (overduePct == null && hit.overduePct != null) overduePct = hit.overduePct;
    if (overdueAmt == null && hit.overdueAmt != null) overdueAmt = hit.overdueAmt;
    if (balance == null && hit.balance != null) balance = hit.balance;
  }

  for (let i = 0; i < list.length; i++) {
    const row = asRecord(list[i]);
    if (!row) continue;
    const nested = asRecord(row[side]);
    if (nested) {
      take(nested.kpis);
      take(nested);
      continue;
    }
    if (row[other]) continue;
    take(row.kpis);
  }

  if (overduePct == null && balance != null && balance > 0 && overdueAmt != null) {
    overduePct = (overdueAmt / balance) * 100;
  }
  return { seen: seen, overduePct: overduePct, overdueAmt: overdueAmt, balance: balance };
}

function overdueSentence(
  q: string,
  side: "AR" | "AP",
  sourceLabel: string,
  fig: { seen: boolean; overduePct: number | null; overdueAmt: number | null }
) {
  const noun = side === "AR" ? "open AR" : "open AP";
  const wantsPct = /percent|pct|%/.test(q) || /versus|\bvs\.?\b/.test(q);
  if (fig.overduePct != null && (wantsPct || fig.overdueAmt == null)) {
    const extra =
      fig.overdueAmt != null && (/versus|\bvs\.?\b|how much/.test(q) || !wantsPct)
        ? " (" + formatMoneyExact(fig.overdueAmt, "signed", "$0.00") + ")"
        : "";
    return (
      formatPct(fig.overduePct, { alreadyPercent: true, digits: 2 }) +
      " of " +
      noun +
      " is overdue" +
      extra +
      " from " +
      sourceLabel +
      "."
    );
  }
  if (fig.overdueAmt != null) {
    const extra =
      fig.overduePct != null
        ? " (" + formatPct(fig.overduePct, { alreadyPercent: true, digits: 2 }) + " of " + noun + ")"
        : "";
    return "Open " + side + " overdue is " + formatMoneyExact(fig.overdueAmt, "signed", "$0.00") + extra + " from " + sourceLabel + ".";
  }
  if (fig.seen) return "Percent of " + noun + " overdue is not available from " + sourceLabel + ".";
  return "Percent of " + noun + " overdue was not returned from " + sourceLabel + ".";
}

function readInventoryValue(payloads: unknown[]) {
  let totalValue: number | null = null;
  let asOf = "";
  let seen = false;
  const list = Array.isArray(payloads) ? payloads : [];
  for (let i = 0; i < list.length; i++) {
    const row = asRecord(list[i]);
    if (!row) continue;
    const kpis = asRecord(row.kpis);
    if (!kpis || !("totalValue" in kpis)) continue;
    seen = true;
    if (totalValue == null) totalValue = finite(kpis.totalValue);
    if (!asOf) asOf = String(row.asOf || "");
  }
  return { seen: seen, totalValue: totalValue, asOf: asOf };
}

function readInventoryShorts(payloads: unknown[]) {
  let atRiskSkus: number | null = null;
  let shortValue: number | null = null;
  let seen = false;
  const list = Array.isArray(payloads) ? payloads : [];
  for (let i = 0; i < list.length; i++) {
    const row = asRecord(list[i]);
    if (!row) continue;
    const kpis = asRecord(row.kpis);
    if (!kpis || (!("atRiskSkus" in kpis) && !("shortValue" in kpis))) continue;
    seen = true;
    if (atRiskSkus == null) atRiskSkus = finite(kpis.atRiskSkus);
    if (shortValue == null) shortValue = finite(kpis.shortValue);
  }
  return { seen: seen, atRiskSkus: atRiskSkus, shortValue: shortValue };
}

function readOpenPo(payloads: unknown[]) {
  let openPoValue: number | null = null;
  let openPoCount: number | null = null;
  let seen = false;
  const list = Array.isArray(payloads) ? payloads : [];
  for (let i = 0; i < list.length; i++) {
    const row = asRecord(list[i]);
    if (!row) continue;
    const kpis = asRecord(row.kpis);
    if (!kpis || !("openPoValue" in kpis || "openPoCount" in kpis)) continue;
    seen = true;
    if (openPoValue == null) openPoValue = finite(kpis.openPoValue);
    if (openPoCount == null) openPoCount = finite(kpis.openPoCount);
  }
  return { seen: seen, openPoValue: openPoValue, openPoCount: openPoCount };
}

function readLateInbound(payloads: unknown[]) {
  let openValue: number | null = null;
  let poCount: number | null = null;
  let seen = false;
  const list = Array.isArray(payloads) ? payloads : [];
  for (let i = 0; i < list.length; i++) {
    const row = asRecord(list[i]);
    if (!row) continue;
    const kpis = asRecord(row.kpis);
    if (kpis && ("openPoValue" in kpis || "openPoCount" in kpis)) continue;
    const totals = asRecord(row.totals);
    if (!totals || !("openValue" in totals || "poCount" in totals || "matching" in totals)) continue;
    seen = true;
    if (openValue == null) openValue = finite(totals.openValue);
    if (poCount == null) poCount = finite(totals.poCount != null ? totals.poCount : totals.matching);
  }
  return { seen: seen, openValue: openValue, poCount: poCount };
}

function readOpsFigures(payloads: unknown[]) {
  let fillSeen = false;
  let fill: number | null = null;
  let backorderRate: number | null = null;
  let boSeen = false;
  let openAmt: number | null = null;
  let lines: number | null = null;
  let age: number | null = null;
  const list = Array.isArray(payloads) ? payloads : [];
  for (let i = 0; i < list.length; i++) {
    const row = asRecord(list[i]);
    if (!row) continue;
    const kpis = asRecord(row.kpis);
    if (kpis && ("fillRate" in kpis || "backorderRate" in kpis)) {
      fillSeen = true;
      if (fill == null) fill = finite(kpis.fillRate);
      if (backorderRate == null) backorderRate = finite(kpis.backorderRate);
    }
    const totals = asRecord(row.totals);
    if (totals && ("openAmt" in totals || "lines" in totals || "orderAge" in totals)) {
      boSeen = true;
      if (openAmt == null) openAmt = finite(totals.openAmt);
      if (lines == null) lines = finite(totals.lines);
      if (age == null) age = finite(totals.orderAge);
    }
  }
  return { fillSeen: fillSeen, fill: fill, backorderRate: backorderRate, boSeen: boSeen, openAmt: openAmt, lines: lines, age: age };
}

function isSalesSource(src: AskCitedLink) {
  if (labelOf(src) === ASK_YTD_SALES_SOURCE_LABEL.toLowerCase()) return true;
  return hrefPath(src.href) === "/invoice-dash/overview";
}

function isArOpenSource(src: AskCitedLink) {
  if (labelOf(src) === ASK_AR_OPEN_SOURCE_LABEL.toLowerCase()) return true;
  return hrefPath(src.href) === "/ar-ap-dash/open";
}

function isApOpenSource(src: AskCitedLink) {
  if (labelOf(src) === ASK_AP_OPEN_SOURCE_LABEL.toLowerCase()) return true;
  return hrefPath(src.href) === "/ar-ap-dash/ap-open";
}

function isInventorySource(src: AskCitedLink) {
  if (labelOf(src) === ASK_INVENTORY_SOURCE_LABEL.toLowerCase()) return true;
  return hrefPath(src.href) === "/inventory-dash/overview";
}

function isInventoryShortsSource(src: AskCitedLink) {
  if (labelOf(src) === ASK_INVENTORY_SHORTS_SOURCE_LABEL.toLowerCase()) return true;
  return hrefPath(src.href) === "/inventory-dash/shorts";
}

function isPurchasingSource(src: AskCitedLink) {
  if (labelOf(src) === ASK_PURCHASING_SOURCE_LABEL.toLowerCase()) return true;
  return hrefPath(src.href) === "/purchasing-dash/overview";
}

function isLateInboundSource(src: AskCitedLink) {
  if (labelOf(src) === ASK_LATE_INBOUND_SOURCE_LABEL.toLowerCase()) return true;
  return hrefPath(src.href) === "/purchasing-dash/late-inbound";
}

function isOpsSource(src: AskCitedLink) {
  if (labelOf(src) === ASK_OPS_SOURCE_LABEL.toLowerCase()) return true;
  return hrefPath(src.href) === "/operations-dash/overview";
}

function isBackordersSource(src: AskCitedLink) {
  if (labelOf(src) === ASK_BACKORDERS_SOURCE_LABEL.toLowerCase()) return true;
  return hrefPath(src.href) === "/operations-dash/backorders";
}

function extractSales(ctx: AskMetricExtractCtx) {
  const q = normQuestion(ctx.question);
  const sales = readSalesFigures(ctx.salesData, ctx.payloads);
  const noun = /\bmerchandise\s+sales\b/.test(q) ? "merchandise sales" : "sales";
  if (sales.total != null) {
    const range = salesRangeLabel(sales.startDate, sales.endDate);
    return (
      (sales.period || "YTD") +
      " " +
      noun +
      " is " +
      formatMoneyExact(sales.total, "signed", "$0.00") +
      (range ? " (" + range + ", America/New_York)" : "") +
      " from " +
      ASK_YTD_SALES_SOURCE_LABEL +
      "."
    );
  }
  return (/\bmerchandise\s+sales\b/.test(q) ? "YTD merchandise sales" : "YTD sales") + " was not returned from " + ASK_YTD_SALES_SOURCE_LABEL + ".";
}

function extractFill(ctx: AskMetricExtractCtx) {
  const fig = readOpsFigures(ctx.payloads);
  if (fig.fill != null) {
    return "Fill rate is " + formatPct(fig.fill) + " (quantity shipped ÷ quantity ordered) from " + ASK_OPS_SOURCE_LABEL + ".";
  }
  if (fig.fillSeen) {
    return "Fill rate is not available — " + ASK_OPS_SOURCE_LABEL + " has no quantity ordered in this window.";
  }
  return "Fill rate was not returned from " + ASK_OPS_SOURCE_LABEL + ".";
}

function extractBackorders(ctx: AskMetricExtractCtx) {
  const fig = readOpsFigures(ctx.payloads);
  const parts: string[] = [];
  if (fig.backorderRate != null) {
    parts.push(
      "Backorder rate is " + formatPct(fig.backorderRate) + " (quantity backordered ÷ quantity ordered) from " + ASK_OPS_SOURCE_LABEL + "."
    );
  } else if (fig.fillSeen) {
    parts.push("Backorder rate is not available from " + ASK_OPS_SOURCE_LABEL + ".");
  } else {
    parts.push("Backorder rate was not returned from " + ASK_OPS_SOURCE_LABEL + ".");
  }
  if (fig.boSeen && fig.openAmt != null) {
    const lines = fig.lines != null ? " across " + String(Math.round(fig.lines)) + " open backorder lines" : "";
    const age = fig.age != null ? ", average age " + formatDays(fig.age) : "";
    parts.push("Open backorders are " + formatMoneyCompact(fig.openAmt) + lines + age + " from " + ASK_BACKORDERS_SOURCE_LABEL + ".");
  } else if (!fig.boSeen) {
    parts.push("Open backorder dollars and age were not returned from " + ASK_BACKORDERS_SOURCE_LABEL + ".");
  }
  return parts.join(" ");
}

const ASK_METRICS: AskMetricDef[] = [
  {
    id: "sales_book",
    tools: ["get_sales"],
    sourceLabel: ASK_YTD_SALES_SOURCE_LABEL,
    sourceMetric: ASK_YTD_SALES_SOURCE_METRIC,
    match: function (q) {
      return isAskSalesBookQuestion(q);
    },
    isSource: function (src) {
      return isSalesSource(src) && !isArOpenSource(src) && !isApOpenSource(src);
    },
    isStep: function (src) {
      return hrefPath(src.href) === "/invoice-dash/overview" || /invoice overview/i.test(String(src.label || ""));
    },
    extract: extractSales,
  },
  {
    id: "ar_overdue",
    tools: ["get_ar_ap_summary"],
    sourceLabel: ASK_AR_OPEN_SOURCE_LABEL,
    sourceMetric: ASK_AR_OVERDUE_SOURCE_METRIC,
    match: function (q) {
      return (/\bar\b/.test(q) || /receivable/.test(q)) && /\boverdue\b/.test(q);
    },
    isSource: function (src) {
      return isArOpenSource(src) && !isApOpenSource(src);
    },
    isStep: function (src) {
      if (isApOpenSource(src)) return false;
      const href = String(src.href || "");
      return isArOpenSource(src) || /ar overdue/i.test(String(src.label || "")) || (/overdue=1/.test(href) && hrefPath(href) === "/ar-ap-dash/open");
    },
    extract: function (ctx) {
      return overdueSentence(normQuestion(ctx.question), "AR", ASK_AR_OPEN_SOURCE_LABEL, readSideOverdue(ctx.payloads, "ar"));
    },
  },
  {
    id: "ap_overdue",
    tools: ["get_ar_ap_summary"],
    sourceLabel: ASK_AP_OPEN_SOURCE_LABEL,
    sourceMetric: ASK_AP_OVERDUE_SOURCE_METRIC,
    match: function (q) {
      return /\bap\b/.test(q) && (/\boverdue\b/.test(q) || /\bversus\b|\bvs\.?\b/.test(q));
    },
    isSource: function (src) {
      return isApOpenSource(src);
    },
    isStep: function (src) {
      return isApOpenSource(src) || /ap overdue/i.test(String(src.label || "")) || hrefPath(src.href) === "/ar-ap-dash/ap-open";
    },
    extract: function (ctx) {
      return overdueSentence(normQuestion(ctx.question), "AP", ASK_AP_OPEN_SOURCE_LABEL, readSideOverdue(ctx.payloads, "ap"));
    },
  },
  {
    id: "inventory_value",
    tools: ["get_inventory_overview"],
    sourceLabel: ASK_INVENTORY_SOURCE_LABEL,
    sourceMetric: ASK_INVENTORY_SOURCE_METRIC,
    match: function (q) {
      if (!/\binventory\b/.test(q)) return false;
      if (/\bgmroi\b/.test(q) && !/\bvalue\b/.test(q)) return false;
      return /\bvalue\b|\bworth\b|stock value/.test(q);
    },
    isSource: function (src) {
      return isInventorySource(src) && !isInventoryShortsSource(src);
    },
    isStep: function (src) {
      return isInventorySource(src) || /inventory overview/i.test(String(src.label || ""));
    },
    extract: function (ctx) {
      const fig = readInventoryValue(ctx.payloads);
      if (fig.totalValue != null) {
        const asOf = fig.asOf ? " as of " + fig.asOf : "";
        return "Inventory value is " + formatMoneyExact(fig.totalValue, "signed", "$0.00") + asOf + " from " + ASK_INVENTORY_SOURCE_LABEL + ".";
      }
      if (fig.seen) return "Inventory value is not available from " + ASK_INVENTORY_SOURCE_LABEL + ".";
      return "Inventory value was not returned from " + ASK_INVENTORY_SOURCE_LABEL + ".";
    },
  },
  {
    id: "inventory_shorts",
    tools: ["get_inventory_shorts"],
    sourceLabel: ASK_INVENTORY_SHORTS_SOURCE_LABEL,
    sourceMetric: ASK_INVENTORY_SHORTS_SOURCE_METRIC,
    match: function (q) {
      return /\bshorts?\b/.test(q) || /at[- ]risk sku/.test(q);
    },
    isSource: function (src) {
      return isInventoryShortsSource(src);
    },
    isStep: function (src) {
      return isInventoryShortsSource(src) || /inventory shorts/i.test(String(src.label || ""));
    },
    extract: function (ctx) {
      const fig = readInventoryShorts(ctx.payloads);
      if (fig.atRiskSkus != null || fig.shortValue != null) {
        const count = fig.atRiskSkus != null ? String(Math.round(fig.atRiskSkus)) + " SKUs are short" : "Short SKUs";
        const dollars = fig.shortValue != null ? " (" + formatMoneyExact(fig.shortValue, "signed", "$0.00") + " at risk)" : "";
        return count + dollars + " from " + ASK_INVENTORY_SHORTS_SOURCE_LABEL + ".";
      }
      if (fig.seen) return "Inventory shorts are not available from " + ASK_INVENTORY_SHORTS_SOURCE_LABEL + ".";
      return "Inventory shorts were not returned from " + ASK_INVENTORY_SHORTS_SOURCE_LABEL + ".";
    },
  },
  {
    id: "open_po",
    tools: ["get_purchasing_overview"],
    sourceLabel: ASK_PURCHASING_SOURCE_LABEL,
    sourceMetric: ASK_OPEN_PO_SOURCE_METRIC,
    match: function (q) {
      return /open (?:on )?pos?\b/.test(q) || /open purchase orders?/.test(q);
    },
    isSource: function (src) {
      return isPurchasingSource(src) && !isLateInboundSource(src);
    },
    isStep: function (src) {
      return isPurchasingSource(src) || /purchasing overview/i.test(String(src.label || ""));
    },
    extract: function (ctx) {
      const fig = readOpenPo(ctx.payloads);
      if (fig.openPoValue != null) {
        const count = fig.openPoCount != null ? " across " + String(Math.round(fig.openPoCount)) + " purchase orders" : "";
        return "Open PO value is " + formatMoneyExact(fig.openPoValue, "signed", "$0.00") + count + " from " + ASK_PURCHASING_SOURCE_LABEL + ".";
      }
      if (fig.seen) return "Open PO value is not available from " + ASK_PURCHASING_SOURCE_LABEL + ".";
      return "Open PO value was not returned from " + ASK_PURCHASING_SOURCE_LABEL + ".";
    },
  },
  {
    id: "late_inbound",
    tools: ["get_purchasing_late_inbound"],
    sourceLabel: ASK_LATE_INBOUND_SOURCE_LABEL,
    sourceMetric: ASK_LATE_INBOUND_SOURCE_METRIC,
    match: function (q) {
      return /late inbound|inbound is late|overdue inbound|past promise/.test(q);
    },
    isSource: function (src) {
      return isLateInboundSource(src);
    },
    isStep: function (src) {
      return isLateInboundSource(src) || /late inbound/i.test(String(src.label || ""));
    },
    extract: function (ctx) {
      const fig = readLateInbound(ctx.payloads);
      if (fig.openValue != null || fig.poCount != null) {
        const dollars = fig.openValue != null ? formatMoneyExact(fig.openValue, "signed", "$0.00") : "an unknown $";
        const count = fig.poCount != null ? " across " + String(Math.round(fig.poCount)) + " overdue POs" : "";
        return "Late inbound is " + dollars + count + " from " + ASK_LATE_INBOUND_SOURCE_LABEL + ".";
      }
      if (fig.seen) return "Late inbound is not available from " + ASK_LATE_INBOUND_SOURCE_LABEL + ".";
      return "Late inbound was not returned from " + ASK_LATE_INBOUND_SOURCE_LABEL + ".";
    },
  },
  {
    id: "fill_rate",
    tools: ["get_operations_overview"],
    sourceLabel: ASK_OPS_SOURCE_LABEL,
    sourceMetric: ASK_FILL_RATE_SOURCE_METRIC,
    match: function (q) {
      return /\bfill\s*rate\b/.test(q);
    },
    isSource: function (src) {
      return isOpsSource(src);
    },
    isStep: function (src) {
      return isOpsSource(src) || /operations overview/i.test(String(src.label || ""));
    },
    extract: extractFill,
  },
  {
    id: "backorders",
    tools: ["get_ops_backorders"],
    sourceLabel: ASK_BACKORDERS_SOURCE_LABEL,
    sourceMetric: ASK_BACKORDERS_SOURCE_METRIC,
    match: function (q) {
      return /\bback[\s-]*orders?\b/.test(q);
    },
    isSource: function (src) {
      return isBackordersSource(src) || isOpsSource(src);
    },
    isStep: function (src) {
      return isBackordersSource(src) || /backorders/i.test(String(src.label || ""));
    },
    extract: extractBackorders,
  },
];

export function requestedAskMetrics(question: string): AskMetricDef[] {
  const q = normQuestion(question);
  if (!q) return [];
  const out: AskMetricDef[] = [];
  for (let i = 0; i < ASK_METRICS.length; i++) {
    const metric = ASK_METRICS[i];
    if (metric.id === "sales_book") {
      if (isAskSalesBookQuestion(question)) out.push(metric);
      continue;
    }
    if (metric.match(q)) out.push(metric);
  }
  return out;
}

export function requestedAskMetricIds(question: string): AskMetricId[] {
  const rows = requestedAskMetrics(question);
  const ids: AskMetricId[] = [];
  for (let i = 0; i < rows.length; i++) ids.push(rows[i].id);
  return ids;
}

export function isAskMultiMetricQuestion(question: string) {
  return requestedAskMetrics(question).length >= 2;
}

export function toolsForRequestedAskMetrics(question: string): string[] {
  const rows = requestedAskMetrics(question);
  const tools: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const needed = rows[i].tools;
    for (let t = 0; t < needed.length; t++) {
      if (tools.indexOf(needed[t]) < 0) tools.push(needed[t]);
    }
  }
  return tools;
}

export function renderAskRequestedMetrics(question: string, salesData: unknown, payloads: unknown[]) {
  const rows = requestedAskMetrics(question);
  const parts: string[] = [];
  const ctx: AskMetricExtractCtx = { question: question, salesData: salesData, payloads: payloads };
  for (let i = 0; i < rows.length; i++) {
    const text = rows[i].extract(ctx);
    if (text) parts.push(text);
  }
  return parts.join(" ");
}

export function pickAskRequestedMetricSources<T extends AskCitedLink>(question: string, sources?: T[] | null): T[] {
  const rows = requestedAskMetrics(question);
  const list = Array.isArray(sources) ? sources : [];
  const out: T[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < rows.length; i++) {
    const metric = rows[i];
    for (let s = 0; s < list.length; s++) {
      const src = list[s];
      if (!metric.isSource(src)) continue;
      const key = labelOf(src) + "\n" + hrefPath(src.href);
      if (seen[key]) continue;
      seen[key] = true;
      out.push(Object.assign({}, src, { metric: metric.sourceMetric }));
    }
  }
  return out;
}

export function pickAskRequestedMetricSteps<T extends AskCitedLink>(question: string, steps?: T[] | null): T[] {
  const rows = requestedAskMetrics(question);
  const list = Array.isArray(steps) ? steps : [];
  const out: T[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < rows.length; i++) {
    const metric = rows[i];
    const hit = firstMatch(list, function (row) {
      return metric.isStep(row);
    });
    if (!hit) continue;
    const key = labelOf(hit) + "\n" + hrefPath(hit.href);
    if (seen[key]) continue;
    seen[key] = true;
    out.push(hit);
  }
  return out;
}
