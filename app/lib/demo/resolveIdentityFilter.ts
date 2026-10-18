/**
 * Map Demo overlay display names back to warehouse keys before SQL filters run.
 * SELECT only — never ALTER NTE_*. Unbounded DISTINCT + ORDER BY so a disguised
 * filter can match any tenant name, not an arbitrary LIMIT subset.
 */

import { getSql } from "../db";
import {
  resolveInformBuyer,
  resolveInformCustomer,
  resolveInformVendor,
  resolveInformWriter,
  type CustomerCandidate,
} from "./overlay";
import { parseYearMonth } from "../parseYearMonth";
import type { SalesmanScope } from "../auth/salesmanFilter";
import { decodeProductLineList, decodeProductLineParam } from "./productLineAlias";
import { sessionDemoEnabled } from "./session";

const CANDIDATE_TTL_MS = 60_000;
const candidateCache: Record<string, { at: number; rows: string[] }> = {};

export function resetProductLineCandidateCacheForTests() {
  const keys = Object.keys(candidateCache);
  for (let i = 0; i < keys.length; i++) delete candidateCache[keys[i]];
}

export function peekProductLineCandidates(companyTag?: string | null): string[] | null {
  const key = companyTag == null ? "" : String(companyTag);
  const hit = candidateCache[key];
  if (!hit || Date.now() - hit.at >= CANDIDATE_TTL_MS) return null;
  return hit.rows;
}

export function collectDistinctLabels(rowSets: unknown[], key = "label"): string[] {
  const out: string[] = [];
  const seen: Record<string, true> = {};
  for (let s = 0; s < rowSets.length; s++) {
    const raw = rowSets[s];
    const list: unknown[] = Array.isArray(raw) ? raw : [];
    for (let i = 0; i < list.length; i++) {
      const row = list[i] as Record<string, unknown> | null;
      const label = String((row && (row[key] != null ? row[key] : row.label)) || "").trim();
      const k = label.toLowerCase();
      if (!label || seen[k]) continue;
      seen[k] = true;
      out.push(label);
    }
  }
  return out;
}

export function collectDistinctCustomerPairs(rowSets: unknown[]): Array<{ custNum: string; name: string }> {
  const out: Array<{ custNum: string; name: string }> = [];
  const seen: Record<string, true> = {};
  for (let s = 0; s < rowSets.length; s++) {
    const raw = rowSets[s];
    const list: unknown[] = Array.isArray(raw) ? raw : [];
    for (let i = 0; i < list.length; i++) {
      const row = list[i] as Record<string, unknown> | null;
      if (!row) continue;
      const custNum = String(row.cust_num != null ? row.cust_num : row.custNum != null ? row.custNum : "").trim();
      const name = String(
        row.name != null
          ? row.name
          : row.label != null
            ? row.label
            : row.cust_nm != null
              ? row.cust_nm
              : row.cname != null
                ? row.cname
                : ""
      ).trim();
      if (!custNum && !name) continue;
      const k = custNum.toLowerCase() + "\0" + name.toLowerCase();
      if (seen[k]) continue;
      seen[k] = true;
      out.push({ custNum: custNum, name: name });
    }
  }
  return out;
}

async function loadWriterCandidates(companyTag: string | null): Promise<string[]> {
  const sql = getSql();
  const [invoiceRows, soRows] = await Promise.all([
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') as label
      FROM public.nte_invoice_h h
      WHERE (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as label
      FROM public.nte_so_h h
      WHERE (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      ORDER BY 1
    `,
  ]);
  return collectDistinctLabels([invoiceRows, soRows]);
}

async function loadCustomerCandidates(companyTag: string | null): Promise<CustomerCandidate[]> {
  const sql = getSql();
  const [invoiceRows, soRows] = await Promise.all([
    sql`
      SELECT DISTINCT TRIM(h.cust_num) as cust_num,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name
      FROM public.nte_invoice_h h
      WHERE (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT TRIM(h.cust_num) as cust_num,
        COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name
      FROM public.nte_so_h h
      WHERE (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      ORDER BY 1
    `,
  ]);
  return collectDistinctCustomerPairs([invoiceRows, soRows]);
}

export async function loadProductLineCandidates(companyTag?: string | null): Promise<string[]> {
  const key = companyTag == null ? "" : String(companyTag);
  const hit = candidateCache[key];
  if (hit && Date.now() - hit.at < CANDIDATE_TTL_MS) return hit.rows;
  const rows = await loadProductLineCandidatesFromDb(companyTag == null ? null : companyTag);
  candidateCache[key] = { at: Date.now(), rows: rows };
  return rows;
}

async function loadProductLineCandidatesFromDb(tag: string | null): Promise<string[]> {
  const sql = getSql();
  const [lineRows, groupRows] = await Promise.all([
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND (${tag}::text IS NULL OR TRIM(d.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND (${tag}::text IS NULL OR TRIM(d.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
  ]);
  const rows = collectDistinctLabels([lineRows, groupRows]);
  return rows;
}

export async function resolveDemoProductLineFilter(
  value: string | null | undefined,
  companyTag?: string | null
): Promise<string | null> {
  const raw = String(value || "").trim();
  if (!raw || raw.toLowerCase() === "all") return value == null ? null : value;
  if (!(await sessionDemoEnabled())) return value == null ? null : value;
  return decodeProductLineParam(raw, await loadProductLineCandidates(companyTag == null ? null : companyTag));
}

export async function applyDemoProductLineDecode<
  T extends {
    productLine?: string | null;
    priceGroup?: string | null;
    productLines?: string[];
    priceGroups?: string[];
  },
>(parsed: T, companyTag?: string | null): Promise<T> {
  const hasLine = !!(parsed.productLine && parsed.productLine !== "all") || !!(parsed.productLines && parsed.productLines.length);
  const hasGroup = !!(parsed.priceGroup && parsed.priceGroup !== "all") || !!(parsed.priceGroups && parsed.priceGroups.length);
  if (!hasLine && !hasGroup) return parsed;
  if (!(await sessionDemoEnabled())) return parsed;
  const candidates = await loadProductLineCandidates(companyTag == null ? null : companyTag);
  const next = Object.assign({}, parsed);
  if (parsed.productLines && parsed.productLines.length) {
    next.productLines = decodeProductLineList(parsed.productLines, candidates);
    next.productLine = next.productLines.length ? next.productLines.join(",") : null;
  } else if (parsed.productLine && parsed.productLine !== "all") {
    next.productLine = decodeProductLineParam(parsed.productLine, candidates);
  }
  if (parsed.priceGroups && parsed.priceGroups.length) {
    next.priceGroups = decodeProductLineList(parsed.priceGroups, candidates);
    next.priceGroup = next.priceGroups.length ? next.priceGroups.join(",") : null;
  } else if (parsed.priceGroup && parsed.priceGroup !== "all") {
    next.priceGroup = decodeProductLineParam(parsed.priceGroup, candidates);
  }
  return next;
}

export async function parseYearMonthForApi(
  request: Request,
  now: Date | undefined,
  scope: SalesmanScope | null | undefined,
  companyTag: string | null
) {
  return applyDemoProductLineDecode(parseYearMonth(request, now, scope), companyTag);
}

export async function resolveDemoWriterFilter(
  writer: string | null | undefined,
  companyTag?: string | null
): Promise<string | null> {
  const raw = String(writer || "").trim();
  if (!raw || raw.toLowerCase() === "all") return writer == null ? null : writer;
  if (!(await sessionDemoEnabled())) return writer == null ? null : writer;
  return resolveInformWriter(raw, await loadWriterCandidates(companyTag == null ? null : companyTag));
}

export async function resolveDemoCustomerFilter(
  customer: string | null | undefined,
  companyTag?: string | null
): Promise<string | null> {
  const raw = String(customer || "").trim();
  if (!raw || raw.toLowerCase() === "all") return customer == null ? null : customer;
  if (!(await sessionDemoEnabled())) return customer == null ? null : customer;
  return resolveInformCustomer(raw, await loadCustomerCandidates(companyTag == null ? null : companyTag));
}

export async function resolveDemoOpsQuery<T extends { writer?: string | null; companyTag?: string | null }>(
  q: T
): Promise<T> {
  if (!q.writer) return q;
  const writer = await resolveDemoWriterFilter(q.writer, q.companyTag || null);
  if (writer === q.writer) return q;
  return Object.assign({}, q, { writer: writer });
}

export async function resolveDemoReturnsQuery<
  T extends { customer?: string | null; companyTag?: string | null },
>(q: T): Promise<T> {
  if (!q.customer) return q;
  const customer = await resolveDemoCustomerFilter(q.customer, q.companyTag || null);
  if (customer === q.customer) return q;
  return Object.assign({}, q, { customer: customer });
}

export async function resolveDemoOpenOrderQuery<
  T extends { writer?: string | null; customer?: string | null; companyTag?: string | null },
>(q: T): Promise<T> {
  const next = Object.assign({}, q);
  let changed = false;
  if (q.writer) {
    const writer = await resolveDemoWriterFilter(q.writer, q.companyTag || null);
    if (writer !== q.writer) {
      next.writer = writer;
      changed = true;
    }
  }
  if (q.customer) {
    const customer = await resolveDemoCustomerFilter(q.customer, q.companyTag || null);
    if (customer !== q.customer) {
      next.customer = customer;
      changed = true;
    }
  }
  return changed ? next : q;
}

export function resolveDemoPurchasingFields<T extends { vendor?: string | null; buyer?: string | null }>(
  q: T,
  catalogs?: { vendors?: string[] | null; buyers?: string[] | null } | null
): T {
  const vendors = catalogs && Array.isArray(catalogs.vendors) ? catalogs.vendors : [];
  const buyers = catalogs && Array.isArray(catalogs.buyers) ? catalogs.buyers : [];
  let changed = false;
  const next = Object.assign({}, q);
  if (q.vendor) {
    const vendor = resolveInformVendor(q.vendor, vendors);
    if (vendor !== q.vendor) {
      next.vendor = vendor;
      changed = true;
    }
  }
  if (q.buyer) {
    const buyer = resolveInformBuyer(q.buyer, buyers);
    if (buyer !== q.buyer) {
      next.buyer = buyer;
      changed = true;
    }
  }
  return changed ? next : q;
}
