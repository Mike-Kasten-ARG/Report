/**
 * Receipt-feed coverage is per companyTag, not the warehouse table.
 * public.nte_po_receipts can hold ~241k rows for other tenants while this
 * tenant (yb on the Nov 9 Inform load) has 0. Schema presence (hasReceipts)
 * is not a row count. Coaches should see "No receipt data loaded", not $0 YTD,
 * when this tenant's COUNT(*) is 0.
 *
 * Combined / multi-tenant scopes gate per tag. Totals keep loaded tenants and
 * call out "Receipts missing for: <tags>".
 */

export const RECEIPT_FEED_TABLE = "nte_po_receipts";
export const PO_HEADER_TABLE = "nte_po_h";
export const PO_LINE_TABLE = "nte_po_d";

export const NO_RECEIPT_DATA_LOADED = "No receipt data loaded";
export const NO_RECEIPT_DATA_DETAIL =
  "Receipt dollars, vendor reliability, and receiving activity cannot be established until the receipt feed lands.";
export const NO_RECEIPT_DATA_NOTE =
  NO_RECEIPT_DATA_LOADED +
  ". Purchase-order headers and lines landed; the receipt feed is empty.";
export const RECEIPTS_MISSING_FOR_PREFIX = "Receipts missing for: ";
export const RECEIPTS_EXCLUDE_NOTE = "Totals exclude those tenants.";
export const ASK_RECEIPT_FEED_UNLOADED =
  NO_RECEIPT_DATA_LOADED + " for this tenant. Do not answer 0 receipts or $0 received.";

export const RECEIPT_FEED_CHECK_ID = "po-receipt-feed";
export const RECEIPT_FEED_CHECK_LABEL = "PO receipt feed";

export type ReceiptFeedTableCount = {
  table: string;
  present?: boolean;
  rows?: number | null;
};

export type ReceiptFeedScope = {
  hasTable: boolean;
  scopedTags: string[];
  loadedTags: string[];
  missingTags: string[];
  receiptFeedLoaded: boolean;
  allLoaded: boolean;
  note: string;
};

function tableRows(tables: ReceiptFeedTableCount[] | null | undefined, name: string) {
  const list = tables || [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].table === name) return list[i];
  }
  return null;
}

function rowCount(row: ReceiptFeedTableCount | null) {
  if (!row || !row.present) return null;
  if (row.rows == null) return null;
  const n = Number(row.rows);
  return Number.isFinite(n) ? n : null;
}

function trimTag(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function uniqueTags(tags: string[] | null | undefined) {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  const list = tags || [];
  for (let i = 0; i < list.length; i++) {
    const tag = trimTag(list[i]);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(tag);
  }
  return out;
}

export function poBookRowCount(tables: ReceiptFeedTableCount[] | null | undefined) {
  const headers = rowCount(tableRows(tables, PO_HEADER_TABLE));
  const lines = rowCount(tableRows(tables, PO_LINE_TABLE));
  return (headers || 0) + (lines || 0);
}

/**
 * True when this tenant's PO book has rows and this tenant's receipt COUNT is
 * missing or 0. Other tenants' receipt rows must not be passed in `tables`.
 */
export function receiptFeedCoveragePartial(tables: ReceiptFeedTableCount[] | null | undefined) {
  if (poBookRowCount(tables) <= 0) return false;
  const receipt = tableRows(tables, RECEIPT_FEED_TABLE);
  if (!receipt || !receipt.present) return true;
  return rowCount(receipt) === 0;
}

/**
 * Empty-state gate. `hasTable` is schema presence of nte_po_receipts only.
 * `tenantRowCount` must be COUNT(*) for this companyTag — never the table's
 * global count. Table present + tenant 0 rows → not loaded (never $0 YTD).
 */
export function isReceiptFeedLoaded(tenantRowCount: number | null | undefined, hasTable: boolean) {
  if (!hasTable) return false;
  const n = tenantRowCount == null ? 0 : Number(tenantRowCount);
  return Number.isFinite(n) && n > 0;
}

/** Fail closed: omitted / unknown is not loaded. */
export function receiptFeedFlagLoaded(value: unknown) {
  return value === true;
}

/**
 * Combined / multi-tenant: gate a vendor row or PO on the owning tenant's
 * feed, not the page-level flag. A yb-only row must not show $0 just because
 * a sibling tenant has receipts. Unknown / blank owner is not loaded — never
 * fall back to the page-level flag.
 */
export function owningTenantReceiptLoaded(
  scope:
    | {
        receiptFeedLoaded?: boolean;
        loadedTags?: string[] | null;
        missingTags?: string[] | null;
      }
    | null
    | undefined,
  owningTags: string[] | string | null | undefined
) {
  const loadedTags = uniqueTags(scope && scope.loadedTags ? scope.loadedTags : []);
  if (!loadedTags.length) return false;
  const tags = uniqueTags(
    Array.isArray(owningTags) ? owningTags : owningTags != null && String(owningTags).trim() ? [String(owningTags)] : []
  );
  if (!tags.length) return false;
  const loadedSet: Record<string, boolean> = {};
  for (let i = 0; i < loadedTags.length; i++) loadedSet[loadedTags[i].toLowerCase()] = true;
  for (let i = 0; i < tags.length; i++) {
    if (loadedSet[tags[i].toLowerCase()]) return true;
  }
  return false;
}

/**
 * Header tags plus TRIM(r.tenant_id) from scoped receipt rows. Blank / null
 * tenant ids are ignored. A receipt-only vendor is owned by its receipt tenant.
 */
export function collectVendorOwningTags(
  headerRows: Array<{ vendor?: unknown; tenant_id?: unknown }> | null | undefined,
  receiptRows: Array<{ vendor?: unknown; tenant_id?: unknown }> | null | undefined
) {
  const map: Record<string, string[]> = {};
  function add(rows: Array<{ vendor?: unknown; tenant_id?: unknown }> | null | undefined) {
    const list = rows || [];
    for (let i = 0; i < list.length; i++) {
      const v = trimTag(list[i].vendor) || "Unknown";
      const tag = trimTag(list[i].tenant_id);
      if (!map[v]) map[v] = [];
      if (tag && map[v].indexOf(tag) < 0) map[v].push(tag);
    }
  }
  add(headerRows);
  add(receiptRows);
  return map;
}

export function receiptsMissingTitle(tags: string[]) {
  return RECEIPTS_MISSING_FOR_PREFIX + uniqueTags(tags).join(", ");
}

export function receiptsMissingNote(tags: string[]) {
  const list = uniqueTags(tags);
  if (!list.length) return "";
  return receiptsMissingTitle(list) + ". " + RECEIPTS_EXCLUDE_NOTE;
}

/**
 * Per-tag gate for combined / multi-tenant scope. `loadedTags` are scoped
 * tags that have at least one nte_po_receipts row. Other tenants' rows must
 * not be passed in.
 */
export function classifyReceiptFeedScope(opts: {
  hasTable: boolean;
  scopedTags: string[];
  loadedTags: string[];
}): ReceiptFeedScope {
  const scopedTags = uniqueTags(opts.scopedTags);
  const loadedSet: Record<string, boolean> = {};
  const loadedIn = uniqueTags(opts.loadedTags);
  for (let i = 0; i < loadedIn.length; i++) loadedSet[loadedIn[i].toLowerCase()] = true;
  const loadedTags: string[] = [];
  const missingTags: string[] = [];
  for (let i = 0; i < scopedTags.length; i++) {
    if (opts.hasTable && loadedSet[scopedTags[i].toLowerCase()]) loadedTags.push(scopedTags[i]);
    else missingTags.push(scopedTags[i]);
  }
  const receiptFeedLoaded = loadedTags.length > 0;
  let note = "";
  if (!receiptFeedLoaded) note = NO_RECEIPT_DATA_LOADED + ". " + NO_RECEIPT_DATA_DETAIL;
  else if (missingTags.length) note = receiptsMissingNote(missingTags);
  return {
    hasTable: !!opts.hasTable,
    scopedTags: scopedTags,
    loadedTags: loadedTags,
    missingTags: missingTags,
    receiptFeedLoaded: receiptFeedLoaded,
    allLoaded: receiptFeedLoaded && missingTags.length === 0,
    note: note,
  };
}

export function askPurchasingReceiptPayload(data: {
  receiptFeedLoaded?: boolean;
  receiptFeedMissingTags?: string[] | null;
  kpis?: { receivedValueYtd?: number | null; receiptsYtd?: number | null } | null;
} | null | undefined) {
  const loaded = receiptFeedFlagLoaded(data && data.receiptFeedLoaded);
  const missing = uniqueTags(data && data.receiptFeedMissingTags ? data.receiptFeedMissingTags : []);
  let receiptNote = "";
  if (!loaded) receiptNote = ASK_RECEIPT_FEED_UNLOADED;
  else if (missing.length) receiptNote = receiptsMissingNote(missing) + " Do not treat missing tenants as $0.";
  const kpis = data && data.kpis;
  const rawReceived =
    kpis && kpis.receivedValueYtd != null
      ? kpis.receivedValueYtd
      : kpis && kpis.receiptsYtd != null
        ? kpis.receiptsYtd
        : null;
  const received = loaded ? rawReceived : null;
  return {
    receiptFeedLoaded: loaded,
    feed_loaded: loaded,
    receiptFeedMissingTags: missing,
    receiptNote: receiptNote || undefined,
    receivedValueYtd: received == null ? null : received,
    receiptsYtd: received == null ? null : received,
  };
}

export function askVendor360ReceiptPayload(
  purchasing:
    | {
        receiptFeedLoaded?: boolean;
        receiptFeedMissingTags?: string[] | null;
        kpis?: {
          receivedValueYtd?: number | null;
          receiptsYtd?: number | null;
          receiptsYtdCount?: number | null;
        } | null;
      }
    | null
    | undefined
) {
  const payload = askPurchasingReceiptPayload(purchasing);
  return {
    receiptFeedLoaded: payload.receiptFeedLoaded,
    feed_loaded: payload.feed_loaded,
    receiptFeedMissingTags: payload.receiptFeedMissingTags,
    receiptNote: payload.receiptNote,
    receivedValueYtd: payload.receivedValueYtd,
    receiptsYtd: payload.receiptsYtd,
    receiptsYtdCount: payload.feed_loaded
      ? purchasing && purchasing.kpis
        ? purchasing.kpis.receiptsYtdCount
        : null
      : null,
  };
}

export function sqlTouchesReceipts(sql: string) {
  return /\bnte_po_receipts\b/i.test(String(sql || ""));
}

export function unloadedAskReceiptSqlResult(tags: string[]) {
  const list = uniqueTags(tags);
  const who = list.length ? list.join(", ") : "this tenant";
  const receiptNote = NO_RECEIPT_DATA_LOADED + " for " + who + ". Do not answer 0 receipts or $0 received.";
  return {
    ok: true as const,
    rows: [] as unknown[],
    feed_loaded: false as const,
    receiptFeedLoaded: false as const,
    receiptNote: receiptNote,
    note: receiptNote,
  };
}

export function packReceiptDrilldown(
  data: {
    receiptFeedLoaded?: boolean;
    rows?: unknown[];
    totals?: { totalValue?: number | null; matching?: number | null; poCount?: number | null } | null;
    ruleNote?: string;
    receiptFeedMissingTags?: string[] | null;
  } | null | undefined,
  summary: { total: number; lineCount: number; poCount: number }
) {
  if (!receiptFeedFlagLoaded(data && data.receiptFeedLoaded)) {
    return {
      revenue: null as number | null,
      lineCount: null as number | null,
      poCount: null as number | null,
      feed_loaded: false as const,
      note: (data && data.ruleNote) || NO_RECEIPT_DATA_LOADED,
    };
  }
  const totals = (data && data.totals) || {};
  const sqlAmount = totals.totalValue;
  const missing = uniqueTags(data && data.receiptFeedMissingTags ? data.receiptFeedMissingTags : []);
  return {
    revenue: sqlAmount != null ? Number(sqlAmount) : summary.total,
    lineCount: totals.matching != null ? Number(totals.matching) : summary.lineCount,
    poCount: totals.poCount != null ? Number(totals.poCount) : summary.poCount,
    feed_loaded: true as const,
    note: missing.length ? receiptsMissingNote(missing) : undefined,
  };
}

export function unloadedReceiptKpis() {
  return {
    mtdCount: null as number | null,
    mtdValue: null as number | null,
    ytdCount: null as number | null,
    ytdValue: null as number | null,
    distinctPos: null as number | null,
    avgLeadDays: null as number | null,
  };
}
