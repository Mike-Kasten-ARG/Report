/**
 * Map Demo overlay display names back to warehouse keys before SQL filters run.
 * SELECT only — never ALTER NTE_*. Unbounded DISTINCT + ORDER BY so a disguised
 * filter can match any tenant name, not an arbitrary LIMIT subset.
 */

import { getSql } from "../db";
import {
  DEMO_UNKNOWN_CUSTOMER,
  resolveInformBuyer,
  resolveInformCustomerPair,
  resolveInformVendor,
  resolveInformWriter,
} from "./overlay";
import { parseYearMonth } from "../parseYearMonth";
import type { SalesmanScope } from "../auth/salesmanFilter";
import {
  decodeProductLineList,
  decodeProductLineParam,
  rememberProductLineCandidates,
  resetRememberedProductLineCandidatesForTests,
  tenantRememberKey,
} from "./productLineAlias";
import { collectSkuPrefixes, decodeSkuList, decodeSkuParam } from "./skuAlias";
import {
  bindVendorAliasMap,
  rememberVendorCandidates,
  resetVendorAliasMapForTests,
  vendorAliasMapsForCandidates,
} from "./vendorAlias";
import {
  rememberCustomerCandidates,
  resetCustomerFilterAliasForTests,
  type CustomerFilterCandidate,
} from "./customerFilterAlias";
import { sessionDemoEnabled } from "./session";

const CANDIDATE_TTL_MS = 60_000;
const candidateCache: Record<string, { at: number; rows: string[] }> = {};
const skuPrefixCache: Record<string, { at: number; rows: string[] }> = {};
const vendorCache: Record<string, { at: number; rows: string[] }> = {};
const customerCache: Record<string, { at: number; rows: CustomerFilterCandidate[] }> = {};

/**
 * Real public.nte_accounting_payments_ar columns from information_schema
 * (DATA WAREHOUSE / prod). Payments AR has cust_num and payment_amount;
 * it does not have a customer display name or ship-to column.
 */
export const NTE_ACCOUNTING_PAYMENTS_AR_COLUMNS = [
  "tenant_id",
  "key",
  "bank",
  "branch",
  "pay_method",
  "crmon",
  "date",
  "entry_date",
  "cust_num",
  "check_num",
  "payment_amount",
  "invoice_num",
  "invoice_date",
  "invoice_amount",
  "cash_appl",
  "disc_amt",
  "adj_amt",
  "adj_gl",
  "misc_desc",
  "misc_gl",
  "misc_amt",
  "category",
  "rank",
  "loaded_at",
] as const;

export async function loadCandidatesOrEmpty<T>(
  label: string,
  fallback: T,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    console.error(label + " failed; Demo identity filters fail-closed", err);
    return fallback;
  }
}

export function resetProductLineCandidateCacheForTests() {
  const keys = Object.keys(candidateCache);
  for (let i = 0; i < keys.length; i++) delete candidateCache[keys[i]];
  const skuKeys = Object.keys(skuPrefixCache);
  for (let i = 0; i < skuKeys.length; i++) delete skuPrefixCache[skuKeys[i]];
  const vendorKeys = Object.keys(vendorCache);
  for (let i = 0; i < vendorKeys.length; i++) delete vendorCache[vendorKeys[i]];
  const customerKeys = Object.keys(customerCache);
  for (let i = 0; i < customerKeys.length; i++) delete customerCache[customerKeys[i]];
  resetRememberedProductLineCandidatesForTests();
  resetVendorAliasMapForTests();
  resetCustomerFilterAliasForTests();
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

export async function loadCustomerCandidates(companyTag?: string | null): Promise<CustomerFilterCandidate[]> {
  const key = tenantRememberKey(companyTag);
  const hit = customerCache[key];
  if (hit && Date.now() - hit.at < CANDIDATE_TTL_MS) {
    rememberCustomerCandidates(key, hit.rows);
    return hit.rows;
  }
  const tag = companyTag == null ? null : companyTag;
  const rows = await loadCandidatesOrEmpty(
    "loadCustomerCandidates",
    [] as CustomerFilterCandidate[],
    async function () {
    const sql = getSql();
    const [invoiceRows, soRows, arOpenRows, arPaidRows, quoteRows] = await Promise.all([
      sql`
        SELECT DISTINCT TRIM(h.cust_num) as cust_num,
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name
        FROM public.nte_invoice_h h
        WHERE (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
        ORDER BY 1
      `,
      sql`
        SELECT DISTINCT TRIM(h.cust_num) as cust_num,
          COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name
        FROM public.nte_so_h h
        WHERE (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
        ORDER BY 1
      `,
      sql`
        SELECT DISTINCT TRIM(ar.cust_num) as cust_num,
          COALESCE(NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as name
        FROM public.nte_accounting_open_ar ar
        WHERE (${tag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${tag})
        ORDER BY 1
      `,
      sql`
        SELECT DISTINCT TRIM(pay.cust_num) as cust_num,
          COALESCE(NULLIF(TRIM(pay.cust_num), ''), 'Unknown') as name
        FROM public.nte_accounting_payments_ar pay
        WHERE (${tag}::text IS NULL OR TRIM(pay.tenant_id::text) = ${tag})
        ORDER BY 1
      `,
      sql`
        SELECT DISTINCT TRIM(h.cust_num) as cust_num,
          COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name
        FROM public.nte_quotes_h h
        WHERE (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
        ORDER BY 1
      `,
    ]);
    return collectDistinctCustomerPairs([invoiceRows, soRows, arOpenRows, arPaidRows, quoteRows]);
  });
  customerCache[key] = { at: Date.now(), rows: rows };
  rememberCustomerCandidates(key, rows);
  return rows;
}

export async function loadProductLineCandidates(companyTag?: string | null): Promise<string[]> {
  const key = companyTag == null ? "" : String(companyTag);
  const hit = candidateCache[key];
  if (hit && Date.now() - hit.at < CANDIDATE_TTL_MS) {
    if (!peekSkuPrefixCandidates(key)) rememberProductLineCandidates(key, hit.rows);
    return hit.rows;
  }
  const rows = await loadProductLineCandidatesFromDb(companyTag == null ? null : companyTag);
  candidateCache[key] = { at: Date.now(), rows: rows };
  if (!peekSkuPrefixCandidates(key)) rememberProductLineCandidates(key, rows);
  return rows;
}

export function peekSkuPrefixCandidates(companyTag?: string | null): string[] | null {
  const key = tenantRememberKey(companyTag);
  const hit = skuPrefixCache[key];
  if (!hit || Date.now() - hit.at >= CANDIDATE_TTL_MS) return null;
  return hit.rows;
}

export async function loadSkuPrefixCandidates(companyTag?: string | null): Promise<string[]> {
  const key = tenantRememberKey(companyTag);
  const hit = skuPrefixCache[key];
  if (hit && Date.now() - hit.at < CANDIDATE_TTL_MS) {
    rememberProductLineCandidates(key, hit.rows);
    return hit.rows;
  }
  const tag = companyTag == null ? null : companyTag;
  const [lines, prods] = await Promise.all([loadProductLineCandidates(tag), loadDistinctProdCodes(tag)]);
  const rows = collectSkuPrefixes(prods, lines);
  skuPrefixCache[key] = { at: Date.now(), rows: rows };
  rememberProductLineCandidates(key, rows);
  return rows;
}

async function loadDistinctProdCodes(tag: string | null): Promise<string[]> {
  const sql = getSql();
  const rows = await sql`
    SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as label
    FROM public.nte_invoice_d d
    WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
      AND (${tag}::text IS NULL OR TRIM(d.tenant_id::text) = ${tag})
    ORDER BY 1
  `;
  return collectDistinctLabels([rows]);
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

export async function loadVendorCandidates(companyTag?: string | null): Promise<string[]> {
  const key = tenantRememberKey(companyTag);
  const hit = vendorCache[key];
  if (hit && Date.now() - hit.at < CANDIDATE_TTL_MS) {
    rememberVendorCandidates(key, hit.rows);
    return hit.rows;
  }
  const tag = companyTag == null ? null : companyTag;
  const labels = await loadCandidatesOrEmpty("loadVendorCandidates", [] as string[], async function () {
    const sql = getSql();
    const [invoiceRows, apOpenRows, apPaidRows] = await Promise.all([
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown') as label
        FROM public.nte_invoice_d d
        WHERE 1=1
          AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND (${tag}::text IS NULL OR TRIM(d.tenant_id::text) = ${tag})
        ORDER BY 1
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(ap.name), ''), NULLIF(TRIM(ap.vendor_num), ''), 'Unknown') as label
        FROM public.nte_accounting_open_ap ap
        WHERE 1=1
          AND (${tag}::text IS NULL OR TRIM(ap.tenant_id::text) = ${tag})
        ORDER BY 1
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown') as label
        FROM public.nte_accounting_payments_ap pay
        WHERE 1=1
          AND (${tag}::text IS NULL OR TRIM(pay.tenant_id::text) = ${tag})
        ORDER BY 1
      `,
    ]);
    return collectDistinctLabels([invoiceRows, apOpenRows, apPaidRows]);
  });
  vendorCache[key] = { at: Date.now(), rows: labels };
  rememberVendorCandidates(key, labels);
  const maps = vendorAliasMapsForCandidates(labels, key);
  bindVendorAliasMap(maps.toReal);
  return labels;
}

export async function resolveDemoVendorFilter(
  value: string | null | undefined,
  companyTag?: string | null
): Promise<string | null> {
  const raw = String(value || "").trim();
  if (!raw || raw.toLowerCase() === "all") return value == null ? null : value;
  if (!(await sessionDemoEnabled())) return value == null ? null : value;
  return resolveInformVendor(raw, await loadVendorCandidates(companyTag == null ? null : companyTag));
}

export async function resolveDemoArQuery<
  T extends { customer?: string | null; vendor?: string | null; companyTag?: string | null },
>(q: T): Promise<T> {
  const next = Object.assign({}, q);
  let changed = false;
  if (q.customer) {
    const customer = await resolveDemoCustomerFilter(q.customer, q.companyTag || null);
    if (customer !== q.customer) {
      next.customer = customer;
      changed = true;
    }
  }
  if (q.vendor) {
    const vendor = await resolveDemoVendorFilter(q.vendor, q.companyTag || null);
    if (vendor !== q.vendor) {
      next.vendor = vendor;
      changed = true;
    }
  }
  return changed ? next : q;
}

export async function resolveDemoSkuFilter(
  value: string | null | undefined,
  companyTag?: string | null
): Promise<string | null> {
  const raw = String(value || "").trim();
  if (!raw || raw.toLowerCase() === "all") return value == null ? null : value;
  if (!(await sessionDemoEnabled())) return value == null ? null : value;
  return decodeSkuParam(raw, await loadSkuPrefixCandidates(companyTag == null ? null : companyTag));
}

export async function applyDemoSkuDecode<
  T extends {
    product?: string | null;
    products?: string[];
    sku?: string | null;
  },
>(parsed: T, companyTag?: string | null): Promise<T> {
  const hasProduct = !!(parsed.product && parsed.product !== "all") || !!(parsed.products && parsed.products.length);
  const hasSku = !!(parsed.sku && parsed.sku !== "all");
  if (!hasProduct && !hasSku) return parsed;
  if (!(await sessionDemoEnabled())) return parsed;
  const candidates = await loadSkuPrefixCandidates(companyTag == null ? null : companyTag);
  const next = Object.assign({}, parsed);
  if (parsed.products && parsed.products.length) {
    next.products = decodeSkuList(parsed.products, candidates);
    next.product = next.products.length ? next.products.join(",") : parsed.product;
  } else if (parsed.product && parsed.product !== "all") {
    next.product = decodeSkuParam(parsed.product, candidates);
  }
  if (parsed.sku && parsed.sku !== "all") {
    next.sku = decodeSkuParam(parsed.sku, candidates);
  }
  return next;
}

export async function resolveDemoInventoryQuery<
  T extends {
    products?: string[];
    lines?: string[];
    priceGroups?: string[];
    companyTag?: string | null;
  },
>(q: T): Promise<T> {
  const hasSku = !!(q.products && q.products.length);
  const hasLine = !!(q.lines && q.lines.length) || !!(q.priceGroups && q.priceGroups.length);
  if (!hasSku && !hasLine) return q;
  if (!(await sessionDemoEnabled())) return q;
  const lineCandidates = await loadProductLineCandidates(q.companyTag == null ? null : q.companyTag);
  const skuCandidates = hasSku ? await loadSkuPrefixCandidates(q.companyTag == null ? null : q.companyTag) : [];
  const next = Object.assign({}, q);
  if (q.lines && q.lines.length) next.lines = decodeProductLineList(q.lines, lineCandidates);
  if (q.priceGroups && q.priceGroups.length) next.priceGroups = decodeProductLineList(q.priceGroups, lineCandidates);
  if (q.products && q.products.length) next.products = decodeSkuList(q.products, skuCandidates);
  return next;
}

export async function parseYearMonthForApi(
  request: Request,
  now: Date | undefined,
  scope: SalesmanScope | null | undefined,
  companyTag: string | null,
  tenantScope?: { mode?: string } | null
) {
  const parsed = await applyDemoSkuDecode(
    await applyDemoProductLineDecode(parseYearMonth(request, now, scope), companyTag),
    companyTag
  );
  if (tenantScope && tenantScope.mode === "combined") {
    return Object.assign({}, parsed, { salesman: null, salesmen: [] });
  }
  try {
    const salesmanParam = String(new URL(request.url).searchParams.get("salesman") || "");
    if (salesmanParam.indexOf(":") >= 0) {
      return Object.assign({}, parsed, { salesman: null, salesmen: [] });
    }
  } catch {
    /* ignore */
  }
  return parsed;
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
  const pair = resolveInformCustomerPair(raw, await loadCustomerCandidates(companyTag == null ? null : companyTag));
  if (pair.name === DEMO_UNKNOWN_CUSTOMER) return DEMO_UNKNOWN_CUSTOMER;
  if (pair.custNum) return pair.custNum;
  return pair.name;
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
  T extends {
    customer?: string | null;
    product?: string | null;
    productLine?: string | null;
    priceGroup?: string | null;
    companyTag?: string | null;
  },
>(q: T): Promise<T> {
  const next = Object.assign({}, q);
  let changed = false;
  if (q.customer) {
    const customer = await resolveDemoCustomerFilter(q.customer, q.companyTag || null);
    if (customer !== q.customer) {
      next.customer = customer;
      changed = true;
    }
  }
  if (q.productLine && q.productLine !== "all") {
    const productLine = await resolveDemoProductLineFilter(q.productLine, q.companyTag || null);
    if (productLine !== q.productLine) {
      next.productLine = productLine;
      changed = true;
    }
  }
  if (q.priceGroup && q.priceGroup !== "all") {
    const priceGroup = await resolveDemoProductLineFilter(q.priceGroup, q.companyTag || null);
    if (priceGroup !== q.priceGroup) {
      next.priceGroup = priceGroup;
      changed = true;
    }
  }
  if (q.product && q.product !== "all") {
    const product = await resolveDemoSkuFilter(q.product, q.companyTag || null);
    if (product !== q.product) {
      next.product = product;
      changed = true;
    }
  }
  return changed ? next : q;
}

export async function resolveDemoOpenOrderQuery<
  T extends {
    writer?: string | null;
    customer?: string | null;
    product?: string | null;
    companyTag?: string | null;
  },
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
  if (q.product && q.product !== "all") {
    const product = await resolveDemoSkuFilter(q.product, q.companyTag || null);
    if (product !== q.product) {
      next.product = product;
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
