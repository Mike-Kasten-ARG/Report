/**
 * Server-side sales book: one query's rows, total = sum, sort in code,
 * verbatim currency rendering. The model must not invent figures.
 */

import { codeInList, uniqueSlsmanCodes } from "../auth/salesmanFilter";
import { formatDateISO, formatMoneyExact, roundMoney } from "../format/display";
import type { TenantScope } from "../tenant-scope";
import { askTopN, isAskSalesBookQuestion, type AskPeriod } from "./period";

export const ASK_SALES_OTHER_LABEL = "Unassigned/Other";

export type AskSalesRow = {
  salesman: string;
  slsmanCodes: string[];
  amount: number;
  total: number;
  sales: number;
  invoiceCount: number;
  count?: number;
  tenantTag?: string;
  tenant?: string;
};

export type AskSalesBook = {
  period: string;
  periodKey: string;
  startDate: string;
  endDate: string;
  timezone: string;
  total: number;
  invoiceCount: number;
  rows: AskSalesRow[];
  sort: "amount_desc";
  restricted: boolean;
};

export type AskSalesRowInput = {
  salesman?: unknown;
  name?: unknown;
  slsmanCodes?: unknown;
  slsman?: unknown;
  amount?: unknown;
  total?: unknown;
  sales?: unknown;
  invoiceCount?: unknown;
  count?: unknown;
  tenantTag?: unknown;
  tenant_tag?: unknown;
  tenant?: unknown;
};

function money(value: unknown) {
  return roundMoney(Number(value) || 0, 2);
}

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function rowAmount(row: AskSalesRowInput) {
  if (row.amount != null && Number.isFinite(Number(row.amount))) return money(row.amount);
  if (row.total != null && Number.isFinite(Number(row.total))) return money(row.total);
  if (row.sales != null && Number.isFinite(Number(row.sales))) return money(row.sales);
  return 0;
}

function rowCodes(row: AskSalesRowInput) {
  if (Array.isArray(row.slsmanCodes)) return uniqueSlsmanCodes(row.slsmanCodes);
  if (row.slsman != null) return uniqueSlsmanCodes(row.slsman);
  return [];
}

function rowName(row: AskSalesRowInput) {
  return str(row.salesman) || str(row.name) || "Unknown";
}

export function isAskSalesFullyRestricted(scope?: TenantScope | null) {
  if (!scope || !scope.tenantTags) return false;
  let restricted = 0;
  let unrestricted = 0;
  for (let i = 0; i < scope.tenantTags.length; i++) {
    const tag = scope.tenantTags[i];
    if (!Object.prototype.hasOwnProperty.call(scope.salesmanByTenant || {}, tag)) {
      unrestricted += 1;
      continue;
    }
    if (scope.salesmanByTenant[tag] == null) unrestricted += 1;
    else restricted += 1;
  }
  return restricted > 0 && unrestricted === 0;
}

function rowAllowed(row: AskSalesRow, scope?: TenantScope | null) {
  if (!scope || !isAskSalesFullyRestricted(scope)) return true;
  const tag = str(row.tenantTag);
  const codes = tag && Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, tag)
    ? scope.salesmanByTenant[tag]
    : null;
  const assigned = codes == null && scope.mode === "single"
    ? scope.salesmanByTenant[scope.primary.tag]
    : codes;
  if (assigned == null) return true;
  const allowed = uniqueSlsmanCodes(assigned);
  if (!allowed.length) return false;
  const have = row.slsmanCodes;
  if (!have.length) return false;
  for (let i = 0; i < have.length; i++) {
    if (codeInList(have[i], allowed)) return true;
  }
  return false;
}

export function shapeAskSalesBook(
  input: {
    rows?: unknown[] | null;
    total?: unknown;
    invoiceCount?: unknown;
    period?: AskPeriod | string | null;
    periodKey?: string;
    periodLabel?: string;
    startDate?: string;
    endDate?: string;
  },
  opts?: {
    scope?: TenantScope | null;
    sortDesc?: boolean;
    topN?: number | null;
    question?: string;
  }
): AskSalesBook {
  const period = input.period;
  const periodObj = period && typeof period === "object" ? period : null;
  const startDate = str(periodObj && periodObj.startDate) || str(input.startDate);
  const endDate = str(periodObj && periodObj.endDate) || str(input.endDate);
  const periodKey = (periodObj && periodObj.key) || str(input.periodKey) || "custom";
  const periodLabel =
    (periodObj && periodObj.label) ||
    str(input.periodLabel) ||
    (typeof period === "string" ? str(period) : "") ||
    periodKey.toUpperCase();
  const scope = opts && opts.scope;
  const restricted = isAskSalesFullyRestricted(scope);
  const raw = Array.isArray(input.rows) ? input.rows : [];
  const rows: AskSalesRow[] = [];
  for (let i = 0; i < raw.length; i++) {
    const src = (raw[i] && typeof raw[i] === "object" ? raw[i] : {}) as AskSalesRowInput;
    const amount = rowAmount(src);
    const invoiceCount = Number(src.invoiceCount != null ? src.invoiceCount : src.count) || 0;
    const next: AskSalesRow = {
      salesman: rowName(src),
      slsmanCodes: rowCodes(src),
      amount: amount,
      total: amount,
      sales: amount,
      invoiceCount: invoiceCount,
      count: invoiceCount,
    };
    const tag = str(src.tenantTag != null ? src.tenantTag : src.tenant_tag);
    if (tag) next.tenantTag = tag;
    const tenant = str(src.tenant);
    if (tenant) next.tenant = tenant;
    if (!rowAllowed(next, scope)) continue;
    rows.push(next);
  }

  rows.sort(function (a, b) {
    if (b.amount !== a.amount) return b.amount - a.amount;
    const name = String(a.salesman).localeCompare(String(b.salesman));
    if (name) return name;
    return String(a.tenantTag || "").localeCompare(String(b.tenantTag || ""));
  });

  let invoiceCount = 0;
  let sum = 0;
  for (let i = 0; i < rows.length; i++) {
    sum = roundMoney(sum + rows[i].amount, 2);
    invoiceCount += Number(rows[i].invoiceCount) || 0;
  }
  const incomingTotal = input.total != null && Number.isFinite(Number(input.total)) ? money(input.total) : sum;
  const topN = opts && opts.topN != null ? opts.topN : askTopN(String((opts && opts.question) || ""));
  let outRows = rows;
  if (topN && rows.length > topN) {
    const head = rows.slice(0, topN);
    const rest = rows.slice(topN);
    let otherAmt = 0;
    let otherCount = 0;
    for (let i = 0; i < rest.length; i++) {
      otherAmt = roundMoney(otherAmt + rest[i].amount, 2);
      otherCount += Number(rest[i].invoiceCount) || 0;
    }
    const leftover = roundMoney(incomingTotal - sum, 2);
    if (!restricted && leftover !== 0) otherAmt = roundMoney(otherAmt + leftover, 2);
    if (otherAmt !== 0 || otherCount) {
      head.push({
        salesman: ASK_SALES_OTHER_LABEL,
        slsmanCodes: [],
        amount: otherAmt,
        total: otherAmt,
        sales: otherAmt,
        invoiceCount: otherCount,
        count: otherCount,
      });
    }
    outRows = head;
  } else if (!restricted) {
    const leftover = roundMoney(incomingTotal - sum, 2);
    if (leftover !== 0) {
      outRows = rows.concat([
        {
          salesman: ASK_SALES_OTHER_LABEL,
          slsmanCodes: [],
          amount: leftover,
          total: leftover,
          sales: leftover,
          invoiceCount: 0,
          count: 0,
        },
      ]);
    }
  }

  let total = 0;
  let tiedCount = 0;
  for (let i = 0; i < outRows.length; i++) {
    total = roundMoney(total + outRows[i].amount, 2);
    tiedCount += Number(outRows[i].invoiceCount) || 0;
  }

  return {
    period: periodLabel,
    periodKey: periodKey,
    startDate: startDate,
    endDate: endDate,
    timezone: "America/New_York",
    total: total,
    invoiceCount: tiedCount || invoiceCount,
    rows: outRows,
    sort: "amount_desc",
    restricted: restricted,
  };
}

export function askSalesHrefRange(book: { startDate?: string; endDate?: string }) {
  const from = str(book.startDate);
  const to = str(book.endDate);
  if (!from || !to) return {};
  return { from: from, to: to, year: "", month: "" };
}

function rowLabel(row: AskSalesRow) {
  if (row.tenant) return row.salesman + " (" + row.tenant + ")";
  return row.salesman;
}

export function renderAskSalesTable(book: AskSalesBook) {
  const range =
    book.startDate && book.endDate && book.startDate === book.endDate
      ? formatDateISO(book.startDate, book.startDate)
      : formatDateISO(book.startDate, book.startDate) + "–" + formatDateISO(book.endDate, book.endDate);
  const lines = [
    book.period +
      " total " +
      formatMoneyExact(book.total, "signed", "$0.00") +
      " (" +
      range +
      ", America/New_York).",
  ];
  if (book.restricted) {
    lines.push("Restricted to your salesman book. Company totals and other reps are not included.");
  }
  if (book.rows.length) {
    lines.push("By salesman:");
    for (let i = 0; i < book.rows.length; i++) {
      const row = book.rows[i];
      lines.push("- " + rowLabel(row) + " " + formatMoneyExact(row.amount, "signed", "$0.00"));
    }
  }
  return lines.join("\n");
}

const MONEY_TOKEN = /\$\(?-?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\)?|\$\(?-?\d+(?:\.\d{1,2})?\)?/g;

export function parseAskCurrencyToken(token: string): number | null {
  const raw = String(token || "").trim();
  if (!raw) return null;
  const neg = raw.charAt(0) === "(" || raw.indexOf("-") >= 0;
  const digits = raw.replace(/[^0-9.]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isFinite(n)) return null;
  return roundMoney(neg ? -n : n, 2);
}

export function currencyTokensInText(text: string) {
  const out: string[] = [];
  const src = String(text || "");
  MONEY_TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MONEY_TOKEN.exec(src))) out.push(m[0]);
  return out;
}

function pushMoney(out: number[], value: unknown) {
  const n = Number(value);
  if (!Number.isFinite(n)) return;
  const rounded = roundMoney(n, 2);
  for (let i = 0; i < out.length; i++) {
    if (out[i] === rounded) return;
  }
  out.push(rounded);
}

const MONEY_KEYS: Record<string, true> = {
  total: true,
  amount: true,
  sales: true,
  gp: true,
  totalRevenue: true,
  mdse: true,
  revenue: true,
  totalGp: true,
  avgInvoiceValue: true,
};

const NEST_KEYS: Record<string, true> = {
  rows: true,
  data: true,
  customers: true,
  products: true,
  selected: true,
  metrics: true,
  mtd: true,
  ytd: true,
};

function collectMoneyValues(value: unknown, out: number[], depth: number) {
  if (value == null || depth > 8) return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) collectMoneyValues(value[i], out, depth + 1);
    return;
  }
  if (typeof value !== "object") return;
  const row = value as Record<string, unknown>;
  const keys = Object.keys(row);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (MONEY_KEYS[key]) pushMoney(out, row[key]);
    else if (NEST_KEYS[key] || Array.isArray(row[key])) collectMoneyValues(row[key], out, depth + 1);
  }
}

export function toolMoneyValues(payloads: unknown[]) {
  const out: number[] = [];
  const list = Array.isArray(payloads) ? payloads : [];
  for (let i = 0; i < list.length; i++) collectMoneyValues(list[i], out, 0);
  return out;
}

export function answerUsesOnlyToolMoney(answer: string, payloads: unknown[]) {
  const allowed = toolMoneyValues(payloads);
  const tokens = currencyTokensInText(answer);
  if (!tokens.length) return true;
  for (let i = 0; i < tokens.length; i++) {
    const n = parseAskCurrencyToken(tokens[i]);
    if (n == null) continue;
    let found = false;
    for (let a = 0; a < allowed.length; a++) {
      if (allowed[a] === n) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

export function guardAskSalesAnswer(
  answer: string,
  book: AskSalesBook | null | undefined,
  payloads?: unknown[]
) {
  const table = book ? renderAskSalesTable(book) : "";
  const sources = (payloads && payloads.length ? payloads.slice() : []).concat(book ? [book] : []);
  if (!book) {
    if (answerUsesOnlyToolMoney(answer, sources)) return { answer: String(answer || ""), replaced: false };
    return { answer: "I do not have a complete answer from the dashboards.", replaced: true };
  }
  const text = String(answer || "").trim();
  if (!text) return { answer: table, replaced: true };
  if (!answerUsesOnlyToolMoney(text, sources)) return { answer: table, replaced: true };
  return { answer: text, replaced: false };
}

export function applyAskSalesFinalAnswer(
  question: string,
  modelAnswer: string,
  salesData: unknown,
  payloads?: unknown[],
  scope?: TenantScope
) {
  const book =
    salesData && typeof salesData === "object"
      ? shapeAskSalesBook(salesData as { rows?: unknown[] | null }, { scope: scope, question: question })
      : null;
  if (isAskSalesBookQuestion(question) && book) return renderAskSalesTable(book);
  return guardAskSalesAnswer(modelAnswer, book, payloads || []).answer;
}
