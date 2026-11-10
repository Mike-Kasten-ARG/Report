/**
 * YTD merchandise sales + % of open AR overdue.
 *
 * Sales-book composition otherwise replaces the whole answer with a salesman
 * table, which drops the overdue figure even when get_ar_ap_summary ran.
 */

import { formatDateISO, formatMoneyExact, formatPct } from "../format/display";

export const ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION =
  "What is YTD merchandise sales, and what percent of open AR is overdue?";

export const ASK_YTD_SALES_SOURCE_LABEL = "Sales by salesman";
export const ASK_AR_OPEN_SOURCE_LABEL = "AR Open";
export const ASK_YTD_SALES_SOURCE_METRIC = "YTD merchandise sales";
export const ASK_AR_OVERDUE_SOURCE_METRIC = "% of open AR overdue";

export type AskCitedLink = {
  label?: string | null;
  href?: string | null;
  metric?: string | null;
};

function finite(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function hrefPath(href: unknown) {
  return String(href || "")
    .split("?")[0]
    .replace(/\/$/, "");
}

export function isAskYtdSalesAndArOverdueQuestion(question: string) {
  const q = String(question || "")
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "'");
  if (!q) return false;
  if (!/\b(?:ytd|year[\s-]*to[\s-]*date)\b/.test(q)) return false;
  if (!/\bmerchandise\s+sales\b|\bsales\b/.test(q)) return false;
  return /(?:percent|pct|%)\s+of\s+open\s+ar\b[\s\S]{0,48}\boverdue\b|\bopen\s+ar\b[\s\S]{0,48}\boverdue\b[\s\S]{0,24}(?:percent|pct|%)/.test(
    q
  );
}

function isSalesBookPayload(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  if (row.ar || row.ap) return false;
  if (row.kpis && typeof row.kpis === "object" && !row.rows) return false;
  if (row.total == null || !Number.isFinite(Number(row.total))) return false;
  return true;
}

function readSalesFigures(salesData: unknown, payloads: unknown[]) {
  const list = [salesData].concat(Array.isArray(payloads) ? payloads : []);
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!isSalesBookPayload(row)) continue;
    const book = row as Record<string, unknown>;
    return {
      total: finite(book.total),
      period: String(book.period || book.periodLabel || "YTD"),
      startDate: String(book.startDate || ""),
      endDate: String(book.endDate || ""),
    };
  }
  return { total: null as number | null, period: "YTD", startDate: "", endDate: "" };
}

function takeArKpis(kpis: unknown) {
  if (!kpis || typeof kpis !== "object" || Array.isArray(kpis)) return null;
  const row = kpis as Record<string, unknown>;
  if (!("overduePct" in row) && !("overdueAmt" in row) && !("balance" in row)) return null;
  return {
    overduePct: finite(row.overduePct),
    balance: finite(row.balance),
    overdueAmt: finite(row.overdueAmt),
  };
}

function readArOverdueFigures(payloads: unknown[]) {
  let overduePct: number | null = null;
  let balance: number | null = null;
  let overdueAmt: number | null = null;
  let seen = false;
  const list = Array.isArray(payloads) ? payloads : [];

  function take(kpis: unknown) {
    const hit = takeArKpis(kpis);
    if (!hit) return;
    seen = true;
    if (overduePct == null && hit.overduePct != null) overduePct = hit.overduePct;
    if (balance == null && hit.balance != null) balance = hit.balance;
    if (overdueAmt == null && hit.overdueAmt != null) overdueAmt = hit.overdueAmt;
  }

  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row || typeof row !== "object") continue;
    const data = row as Record<string, unknown>;
    const ar = data.ar && typeof data.ar === "object" ? (data.ar as Record<string, unknown>) : null;
    if (ar) {
      take(ar.kpis);
      take(ar);
      continue;
    }
    if (data.ap) continue;
    take(data.kpis);
  }

  if (overduePct == null && balance != null && balance > 0 && overdueAmt != null) {
    overduePct = (overdueAmt / balance) * 100;
  }
  return { seen: seen, overduePct: overduePct, balance: balance, overdueAmt: overdueAmt };
}

function salesRangeLabel(startDate: string, endDate: string) {
  if (!startDate || !endDate) return "";
  if (startDate === endDate) return formatDateISO(startDate, startDate);
  return formatDateISO(startDate, startDate) + "–" + formatDateISO(endDate, endDate);
}

export function renderAskYtdSalesAndArOverdue(salesData: unknown, payloads: unknown[]) {
  const sales = readSalesFigures(salesData, payloads);
  const ar = readArOverdueFigures(payloads);
  const parts: string[] = [];
  if (sales.total != null) {
    const range = salesRangeLabel(sales.startDate, sales.endDate);
    parts.push(
      (sales.period || "YTD") +
        " merchandise sales is " +
        formatMoneyExact(sales.total, "signed", "$0.00") +
        (range ? " (" + range + ", America/New_York)" : "") +
        " from " +
        ASK_YTD_SALES_SOURCE_LABEL +
        "."
    );
  } else {
    parts.push("YTD merchandise sales was not returned from " + ASK_YTD_SALES_SOURCE_LABEL + ".");
  }
  if (ar.overduePct != null) {
    parts.push(
      formatPct(ar.overduePct, { alreadyPercent: true, digits: 2 }) +
        " of open AR is overdue from " +
        ASK_AR_OPEN_SOURCE_LABEL +
        "."
    );
  } else if (ar.seen) {
    parts.push("Percent of open AR overdue is not available from " + ASK_AR_OPEN_SOURCE_LABEL + ".");
  } else {
    parts.push("Percent of open AR overdue was not returned from " + ASK_AR_OPEN_SOURCE_LABEL + ".");
  }
  return parts.join(" ");
}

function isSalesSource(src: AskCitedLink) {
  const label = String(src.label || "").toLowerCase();
  if (label === ASK_YTD_SALES_SOURCE_LABEL.toLowerCase()) return true;
  return hrefPath(src.href) === "/invoice-dash/overview";
}

function isArOpenSource(src: AskCitedLink) {
  const label = String(src.label || "").toLowerCase();
  if (label === ASK_AR_OPEN_SOURCE_LABEL.toLowerCase()) return true;
  const path = hrefPath(src.href);
  return path === "/ar-ap-dash/open";
}

function isApOpenSource(src: AskCitedLink) {
  const label = String(src.label || "").toLowerCase();
  if (label === "ap open") return true;
  return hrefPath(src.href) === "/ar-ap-dash/ap-open";
}

function firstMatch<T extends AskCitedLink>(rows: T[], pred: (row: T) => boolean): T | null {
  for (let i = 0; i < rows.length; i++) {
    if (pred(rows[i])) return rows[i];
  }
  return null;
}

/** Keep the sales chip on the YTD figure and AR Open on overdue % — never AP Open. */
export function pickAskYtdSalesAndArOverdueSources<T extends AskCitedLink>(sources?: T[] | null): T[] {
  const list = Array.isArray(sources) ? sources : [];
  const out: T[] = [];
  const sales = firstMatch(list, isSalesSource);
  const ar = firstMatch(list, function (row) {
    return isArOpenSource(row) && !isApOpenSource(row);
  });
  if (sales) out.push(Object.assign({}, sales, { metric: ASK_YTD_SALES_SOURCE_METRIC }));
  if (ar) out.push(Object.assign({}, ar, { metric: ASK_AR_OVERDUE_SOURCE_METRIC }));
  return out;
}

export function pickAskYtdSalesAndArOverdueSteps<T extends AskCitedLink>(steps?: T[] | null): T[] {
  const list = Array.isArray(steps) ? steps : [];
  const out: T[] = [];
  const invoice = firstMatch(list, function (row) {
    return hrefPath(row.href) === "/invoice-dash/overview" || /invoice overview/i.test(String(row.label || ""));
  });
  const ar = firstMatch(list, function (row) {
    if (isApOpenSource(row)) return false;
    const href = String(row.href || "");
    return isArOpenSource(row) || /ar overdue/i.test(String(row.label || "")) || /overdue=1/.test(href);
  });
  if (invoice) out.push(invoice);
  if (ar) out.push(ar);
  return out;
}
