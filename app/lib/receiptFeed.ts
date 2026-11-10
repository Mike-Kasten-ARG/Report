/**
 * Receipt-feed coverage is per companyTag, not the warehouse table.
 * public.nte_po_receipts can hold ~241k rows for other tenants while this
 * tenant (yb on the Nov 9 Inform load) has 0. Schema presence (hasReceipts)
 * is not a row count. Coaches should see "No receipt data loaded", not $0 YTD,
 * when this tenant's COUNT(*) is 0.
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

export const RECEIPT_FEED_CHECK_ID = "po-receipt-feed";
export const RECEIPT_FEED_CHECK_LABEL = "PO receipt feed";

export type ReceiptFeedTableCount = {
  table: string;
  present?: boolean;
  rows?: number | null;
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
