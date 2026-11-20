import { nyCalendarIso, nyToday } from "../collections/aging";
import { crmAccountHref } from "./accountsRoutes";
import { parseAmount, textField } from "./opportunityModel";
import { crmOrderHref, crmQuoteHref } from "./opportunityRoutes";

export const CRM_QUOTE_STATUSES = ["open", "expired", "converted"] as const;
export type CrmQuoteStatus = (typeof CRM_QUOTE_STATUSES)[number];

export const CRM_WAREHOUSE_QUOTES_H = "public.nte_quotes_h";
export const CRM_WAREHOUSE_QUOTES_D = "public.nte_quotes_d";
export const CRM_WAREHOUSE_QUOTES_CONVERTED = "public.nte_quotes_converted";
export const CRM_WAREHOUSE_SO_H = "public.nte_so_h";
export const CRM_WAREHOUSE_SO_D = "public.nte_so_d";

export type CrmQuoteDollars = {
  ordVal: number | null;
  mdseTot: number | null;
  costTot: number | null;
  gp: number | null;
  taxAmt: number | null;
  freight: number | null;
  miscChargeAmt: number | null;
};

export type CrmQuoteLine = {
  orderNum: string;
  prod: string;
  qtyOpen: number | null;
  price: number | null;
  netPrice: number | null;
  gpDollars: number | null;
  uom: string;
  lineCnt: string;
  warehouse: string;
  itemGroup: string;
};

export type CrmBookedSo = {
  orderNum: string;
  href: string;
  custNum: string;
  customerName: string;
  nteCustomerId: string;
  accountHref: string | null;
  ordDate: string;
  writer: string;
  salesman: string;
  branch: string;
  warehouse: string;
  allStatus: string;
  dollars: CrmQuoteDollars;
  found: boolean;
  lines: CrmQuoteLine[];
};

export type CrmWarehouseQuote = {
  id: string;
  quoteNumber: string;
  name: string;
  href: string;
  nteCustomerId: string;
  accountName: string;
  accountHref: string | null;
  custNum: string;
  salesman: string;
  opportunityId: string;
  opportunityName: string;
  opportunityHref: string;
  status: CrmQuoteStatus;
  amount: number | null;
  dollars: CrmQuoteDollars;
  validUntil: string;
  quoteDate: string;
  expDate: string;
  allStatus: string;
  notes: string;
  createdAt: string;
  converted: boolean;
  soOrderNum: string;
  soHref: string | null;
  convertedEntryDate: string;
  soAmount: number | null;
  daysToConvert: number | null;
  sourceTable: typeof CRM_WAREHOUSE_QUOTES_H;
};

export type CrmWarehouseQuoteDetail = CrmWarehouseQuote & {
  lines: CrmQuoteLine[];
  bookedSo: CrmBookedSo | null;
};

export type CrmQuoteConversionIntel = {
  convertedCount: number;
  expiredCount: number;
  openCount: number;
  totalCount: number;
  conversionRatePct: number | null;
  closedWinRatePct: number | null;
  medianDaysToConvert: number | null;
  avgDaysToConvert: number | null;
  datedConversions: number;
  undatedConversions: number;
  convertedQuoteAmount: number | null;
  expiredAmount: number | null;
  convertedSoAmount: number | null;
  convertedWithSo: number;
  convertedWithoutSo: number;
  convertedQuoteAmountWithSo: number | null;
};

export type CrmWarehouseQuoteSummary = {
  total: number;
  open: number;
  expired: number;
  converted: number;
  openAmount: number;
  conversion: CrmQuoteConversionIntel;
};

export function isCrmQuoteStatus(value: unknown): value is CrmQuoteStatus {
  return CRM_QUOTE_STATUSES.indexOf(value as CrmQuoteStatus) >= 0;
}

export function parseQuoteStatusFilter(value?: string | null): CrmQuoteStatus | "" {
  const raw = textField(value).toLowerCase();
  return isCrmQuoteStatus(raw) ? raw : "";
}

/**
 * Converted table wins. Else expired if exp_date is a real calendar date
 * before America/New_York today. Else open.
 *
 * Matches BI quoteDashboardStatus: warehouse all_status `E` is not an
 * expiry signal, and invalid/empty dates are missing dates (open), not
 * expired. Converted still wins even when the date is in the past.
 */
export function deriveQuoteStatus(opts: {
  converted?: boolean | null;
  allStatus?: string | null;
  expDate?: string | Date | null;
  now?: Date | null;
}): CrmQuoteStatus {
  if (opts.converted) return "converted";
  const expIso = quoteExpCalendarIso(opts.expDate);
  if (expIso && expIso < nyToday(opts.now || new Date())) return "expired";
  return "open";
}

function quoteExpCalendarIso(value: unknown): string {
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) return "";
    return nyCalendarIso(value);
  }
  return parseInformDate(value);
}

/**
 * Real Y-M-D only. Invalid calendar dates (Feb 31, month 13) return "".
 * Date.UTC maps years 0–99 to the 1900s; setUTCFullYear keeps year >= 1 as-is
 * so ISO 0050-01-01 is year 50, matching SQL ::date.
 */
function calendarIsoFromParts(year: number, month: number, day: number): string {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return "";
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const dt = new Date(0);
  dt.setUTCFullYear(year, month - 1, day);
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return "";
  }
  return (
    String(year).padStart(4, "0") +
    "-" +
    String(month).padStart(2, "0") +
    "-" +
    String(day).padStart(2, "0")
  );
}

/** Postgres position(letter in all_status) — case-sensitive, 1-based. */
export function positionStatusLetter(allStatus: string | null | undefined, letter: string): boolean {
  const raw = allStatus == null ? "" : String(allStatus);
  const needle = String(letter || "");
  if (!needle) return false;
  return raw.indexOf(needle) >= 0;
}

export function parseInformMoney(value: unknown): number | null {
  return parseAmount(value);
}

/**
 * Shared with informDateSql: only a real MM/DD/YYYY, MM/DD/YY (2000+YY),
 * or ISO YYYY-MM-DD with year >= 1. Hyphen MDY, 5-digit years, and
 * Date.parse junk are invalid ("" → open).
 * Postgres TRIM() strips spaces only; JS String.trim() also strips tabs
 * and newlines, so space-only trim here. Tab/newline padding is invalid.
 */
export function parseInformDate(value: unknown): string {
  const raw =
    value instanceof Date
      ? value.toISOString()
      : String(value == null ? "" : value).replace(/^ +| +$/g, "");
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return calendarIsoFromParts(Number(raw.slice(0, 4)), Number(raw.slice(5, 7)), Number(raw.slice(8, 10)));
  }
  const mdy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (mdy) {
    const year = mdy[3].length === 2 ? Number("20" + mdy[3]) : Number(mdy[3]);
    return calendarIsoFromParts(year, Number(mdy[1]), Number(mdy[2]));
  }
  return "";
}

/** Days from quote_date to converted entry_date. Null when a date is missing or inverted. */
export function daysBetweenInformDates(from: unknown, to: unknown): number | null {
  const start = parseInformDate(from);
  const end = parseInformDate(to);
  if (!start || !end) return null;
  const a = Date.parse(start + "T00:00:00.000Z");
  const b = Date.parse(end + "T00:00:00.000Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const days = Math.round((b - a) / 86400000);
  if (days < 0) return null;
  return days;
}

export function emptyQuoteDollars(): CrmQuoteDollars {
  return {
    ordVal: null,
    mdseTot: null,
    costTot: null,
    gp: null,
    taxAmt: null,
    freight: null,
    miscChargeAmt: null,
  };
}

/** Dollars only. Never map gp_2 / gp_pct. */
export function mapQuoteDollars(row: Record<string, unknown>): CrmQuoteDollars {
  return {
    ordVal: parseInformMoney(first(row, ["ord_val", "ordVal"])),
    mdseTot: parseInformMoney(first(row, ["mdse_tot", "mdseTot"])),
    costTot: parseInformMoney(first(row, ["cost_tot", "costTot"])),
    gp: parseInformMoney(first(row, ["gp", "gp_dollar", "gpDollar"])),
    taxAmt: parseInformMoney(first(row, ["tax_amt", "taxAmt"])),
    freight: parseInformMoney(first(row, ["freight"])),
    miscChargeAmt: parseInformMoney(first(row, ["misc_charge_amt", "miscChargeAmt"])),
  };
}

export function mapWarehouseQuote(row: Record<string, unknown>): CrmWarehouseQuote | null {
  const quoteNumber = textField(first(row, ["quote_number", "quoteNumber", "order_num", "orderNum", "id"]));
  if (!quoteNumber) return null;
  const nteCustomerId = textField(first(row, ["nte_customer_id", "nteCustomerId"]));
  const converted = Boolean(row.converted);
  const allStatus = textField(first(row, ["all_status", "allStatus"]));
  const expDate = textField(first(row, ["exp_date", "expDate", "valid_until", "validUntil"]));
  const status = deriveQuoteStatus({ converted: converted, allStatus: allStatus, expDate: expDate });
  const soOrderNum = textField(first(row, ["so_order_num", "soOrderNum"]));
  const dollars = mapQuoteDollars(row);
  return {
    id: quoteNumber,
    quoteNumber: quoteNumber,
    name: textField(first(row, ["name", "cust_name", "custName"])) || quoteNumber,
    href: crmQuoteHref(quoteNumber),
    nteCustomerId: nteCustomerId,
    accountName: textField(first(row, ["account_name", "accountName", "cust_name", "custName"])),
    accountHref: crmAccountHref(nteCustomerId) || null,
    custNum: textField(first(row, ["cust_num", "custNum"])),
    salesman: textField(first(row, ["salesman", "slsman"])),
    opportunityId: "",
    opportunityName: "",
    opportunityHref: "",
    status: status,
    amount: dollars.ordVal,
    dollars: dollars,
    validUntil: parseInformDate(expDate),
    quoteDate: parseInformDate(first(row, ["quote_date", "quoteDate"])),
    expDate: parseInformDate(expDate),
    allStatus: allStatus,
    notes: "",
    createdAt: textField(first(row, ["quote_date", "quoteDate", "loaded_at", "loadedAt"])),
    converted: status === "converted",
    soOrderNum: soOrderNum,
    soHref: soOrderNum ? crmOrderHref(soOrderNum) : null,
    convertedEntryDate: textField(first(row, ["converted_entry_date", "convertedEntryDate", "entry_date"])),
    soAmount: parseInformMoney(first(row, ["so_ord_val", "soOrdVal", "soAmount"])),
    daysToConvert: daysToConvertFromRow(row, status === "converted"),
    sourceTable: CRM_WAREHOUSE_QUOTES_H,
  };
}

function daysToConvertFromRow(row: Record<string, unknown>, converted: boolean): number | null {
  if (!converted) return null;
  const raw = first(row, ["days_to_convert", "daysToConvert"]);
  if (raw != null && raw !== "") {
    const n = parseInformMoney(raw);
    if (n != null && n >= 0) return n;
  }
  return daysBetweenInformDates(
    first(row, ["quote_date", "quoteDate"]),
    first(row, ["converted_entry_date", "convertedEntryDate", "entry_date"])
  );
}

export function mapQuoteLine(row: Record<string, unknown>): CrmQuoteLine | null {
  const orderNum = textField(first(row, ["order_num", "orderNum", "ORDER#", "quote_num"]));
  const prod = textField(first(row, ["prod", "PROD"]));
  if (!orderNum && !prod) return null;
  return {
    orderNum: orderNum,
    prod: prod,
    qtyOpen: parseInformMoney(first(row, ["qty_open", "qtyOpen", "QTY.OPEN", "QTYORD"])),
    price: parseInformMoney(first(row, ["price", "PRICE"])),
    netPrice: parseInformMoney(first(row, ["net_price", "netPrice", "NET.PRICE"])),
    gpDollars: parseInformMoney(first(row, ["gp_dollars", "gpDollars", "GP.DOLLARS", "gp"])),
    uom: textField(first(row, ["uom", "UOM"])),
    lineCnt: textField(first(row, ["line_cnt", "lineCnt", "LINE.CNT", "lin_c"])),
    warehouse: textField(first(row, ["line_item_whse", "warehouse", "LINE.ITEM.WHSE"])),
    itemGroup: textField(first(row, ["item_group_name", "itemGroup"])),
  };
}

export function warehouseQuoteMatchesQuery(
  row: Pick<CrmWarehouseQuote, "quoteNumber" | "name" | "accountName" | "custNum" | "status" | "soOrderNum">,
  q?: string | null
): boolean {
  const needle = textField(q).toLowerCase();
  if (!needle) return true;
  return (
    row.quoteNumber.toLowerCase().indexOf(needle) >= 0 ||
    row.name.toLowerCase().indexOf(needle) >= 0 ||
    row.accountName.toLowerCase().indexOf(needle) >= 0 ||
    row.custNum.toLowerCase().indexOf(needle) >= 0 ||
    row.status.toLowerCase().indexOf(needle) >= 0 ||
    row.soOrderNum.toLowerCase().indexOf(needle) >= 0
  );
}

function first(row: Record<string, unknown>, keys: string[]): unknown {
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (Object.prototype.hasOwnProperty.call(row, key) && row[key] != null && row[key] !== "") {
      return row[key];
    }
  }
  const lower: Record<string, unknown> = {};
  const names = Object.keys(row);
  for (let i = 0; i < names.length; i++) {
    lower[names[i].toLowerCase()] = row[names[i]];
  }
  for (let i = 0; i < keys.length; i++) {
    const hit = lower[keys[i].toLowerCase()];
    if (hit != null && hit !== "") return hit;
  }
  return undefined;
}
