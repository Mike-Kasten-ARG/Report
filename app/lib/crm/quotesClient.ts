import type { CrmQuote } from "./opportunityModel";
import { parseAmount, textField } from "./opportunityModel";
import { CRM_QUOTES_API_HREF, CRM_QUOTE_STATUS_PARAM, CRM_OPPORTUNITIES_SEARCH_PARAM, CRM_OWNER_PARAM } from "./opportunityRoutes";
import { parseOwnerFilterParam } from "./ownerFilters";
import { emptyQuoteConversionIntel, mapQuoteConversion } from "./quoteConversion";
import { isCrmQuoteStatus, type CrmWarehouseQuoteSummary } from "./quoteTruthModel";

export type CrmQuotesSummary = CrmWarehouseQuoteSummary;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function mapQuote(row: unknown): CrmQuote | null {
  const rec = asRecord(row);
  if (!rec) return null;
  const id = textField(rec.id || rec.quoteNumber);
  if (!id) return null;
  const dollarsRec = asRecord(rec.dollars);
  return {
    id: id,
    opportunityId: textField(rec.opportunityId),
    nteCustomerId: textField(rec.nteCustomerId),
    accountName: textField(rec.accountName),
    accountHref: textField(rec.accountHref) || null,
    opportunityName: textField(rec.opportunityName),
    opportunityHref: textField(rec.opportunityHref),
    quoteNumber: textField(rec.quoteNumber) || id,
    name: textField(rec.name) || textField(rec.quoteNumber) || id,
    amount: parseAmount(rec.amount),
    status: isCrmQuoteStatus(rec.status) ? rec.status : textField(rec.status) || "open",
    validUntil: textField(rec.validUntil),
    notes: textField(rec.notes),
    createdAt: textField(rec.createdAt),
    href: textField(rec.href) || undefined,
    custNum: textField(rec.custNum),
    quoteDate: textField(rec.quoteDate),
    allStatus: textField(rec.allStatus),
    converted: !!rec.converted,
    soOrderNum: textField(rec.soOrderNum),
    soHref: textField(rec.soHref) || null,
    convertedEntryDate: textField(rec.convertedEntryDate),
    soAmount: parseAmount(rec.soAmount),
    daysToConvert: parseAmount(rec.daysToConvert),
    dollars: dollarsRec
      ? {
          ordVal: parseAmount(dollarsRec.ordVal),
          mdseTot: parseAmount(dollarsRec.mdseTot),
          costTot: parseAmount(dollarsRec.costTot),
          gp: parseAmount(dollarsRec.gp),
          taxAmt: parseAmount(dollarsRec.taxAmt),
          freight: parseAmount(dollarsRec.freight),
          miscChargeAmt: parseAmount(dollarsRec.miscChargeAmt),
        }
      : undefined,
    sourceTable: textField(rec.sourceTable) || undefined,
  };
}

function mapSummary(value: unknown): CrmQuotesSummary {
  const rec = asRecord(value) || {};
  const conversion = rec.conversion != null ? mapQuoteConversion(rec.conversion) : emptyQuoteConversionIntel();
  if (rec.conversion == null && (Number(rec.total) || 0) > 0) {
    const built = mapQuoteConversion({
      totalCount: rec.total,
      openCount: rec.open,
      expiredCount: rec.expired,
      convertedCount: rec.converted,
    });
    return {
      total: Number(rec.total) || 0,
      open: Number(rec.open) || 0,
      expired: Number(rec.expired) || 0,
      converted: Number(rec.converted) || 0,
      openAmount: parseAmount(rec.openAmount) || 0,
      conversion: built,
    };
  }
  return {
    total: Number(rec.total) || 0,
    open: Number(rec.open) || 0,
    expired: Number(rec.expired) || 0,
    converted: Number(rec.converted) || 0,
    openAmount: parseAmount(rec.openAmount) || 0,
    conversion: conversion,
  };
}

export async function fetchCrmQuotes(
  opts: { q?: string; status?: string; owner?: string; lite?: boolean },
  fetcher: typeof fetch = fetch
): Promise<{
  quotes: CrmQuote[];
  q: string;
  status: string;
  truncated: boolean;
  lite: boolean;
  summary: CrmQuotesSummary;
  error: string;
  statusCode: number;
}> {
  const params = new URLSearchParams();
  const q = textField(opts.q);
  const status = textField(opts.status);
  const owner = parseOwnerFilterParam(opts.owner);
  if (q) params.set(CRM_OPPORTUNITIES_SEARCH_PARAM, q);
  if (status) params.set(CRM_QUOTE_STATUS_PARAM, status);
  if (owner) params.set(CRM_OWNER_PARAM, owner);
  if (opts.lite) params.set("lite", "1");
  const qs = params.toString();
  const res = await fetcher(CRM_QUOTES_API_HREF + (qs ? "?" + qs : ""));
  const body = await res.json().catch(function () {
    return {};
  });
  const record = asRecord(body) || {};
  const source = asRecord(record.source);
  const rows = Array.isArray(record.quotes) ? record.quotes : [];
  const quotes: CrmQuote[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapQuote(rows[i]);
    if (mapped) quotes.push(mapped);
  }
  return {
    quotes: quotes,
    q: textField(record.q) || q,
    status: textField(record.status) || status,
    truncated: !!record.truncated,
    lite: !!record.lite || !!opts.lite,
    summary: mapSummary(record.summary || (source && source.summary)),
    error: textField(record.error) || (res.ok ? "" : "Failed to load CRM quotes"),
    statusCode: res.status,
  };
}
