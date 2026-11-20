// @ts-nocheck
import { resolveScopedTenantTags } from "./tenantScopeQuery";
import { capIsoToNyToday, executiveWindows, trailingScoreMonths } from "./years";
import {
  AGED_OPEN_DAYS,
  lateOpenPredicateSql,
  lateOpenSplitSelectSql,
  LATE_ROW_MAX,
  MONTHLY_MONTHS,
  OPEN_ROW_MAX,
  RECEIPT_ROW_MAX,
  RECENT_RECEIPT_DAYS,
  TOP_VENDORS,
  VENDOR_ROW_MAX,
  clampRate,
  isoDay,
  labels,
  num,
  numOrNull,
  openSortDir,
  openSortKey,
  purchasingKpiBounds,
  purchasingOrderedScope,
  sqlBetweenDates,
  text,
  trendLabel,
  uniqueSorted,
} from "./purchasingQuery";
import { QUOTE_DASHBOARD_TODAY_SQL } from "./quoteDashboardStatus";
import {
  LATE_LINE_ROW_MAX,
  aggregateLateLinesByKey,
  buildLateInboundLineSql,
  completeLateLineRows,
  lateLineKey,
  lateLineQtySql,
  listedPoPairs,
  overlayLateLineDisplay,
  pickLateInboundLineColumns,
  trimLateLineTenantBind,
} from "./lateInboundDisplay";
import { mapPoDetailLines, pickPoLineSourceColumns } from "./poLineMap";
import { sqlBusinessDate } from "./sqlDate";
import { loadPoSchema, qi, receiptAmountSql, runSql, sqlDate, sqlMoney, sqlText, sqlWhse } from "./purchasingSchema";
import {
  NO_RECEIPT_DATA_DETAIL,
  NO_RECEIPT_DATA_LOADED,
  classifyReceiptFeedScope,
  collectVendorOwningTags,
  owningTenantReceiptLoaded,
  receiptsMissingTitle,
  RECEIPTS_EXCLUDE_NOTE,
  unloadedReceiptKpis,
  type ReceiptFeedScope,
} from "./receiptFeed";

function todoNote(_todos: string[]) {
  return "";
}

function hIdent(schema, field: string) {
  const name = schema.h[field];
  return name ? "h." + qi(name) : null;
}

function dIdent(schema, field: string) {
  const name = schema.d[field];
  return name ? "d." + qi(name) : null;
}

function rIdent(schema, field: string) {
  const name = schema.r[field];
  return name ? "r." + qi(name) : null;
}

function closedStatusSql(statusExpr: string) {
  return (
    "LOWER(TRIM((" +
    statusExpr +
    ")::text)) IN ('c','closed','complete','completed','cancelled','canceled','void','x')"
  );
}

function openPredicate(schema) {
  const openValue = hIdent(schema, "openValue");
  const status = hIdent(schema, "status");
  if (openValue && status) {
    return "(" + sqlMoney(openValue) + " > 0 OR (NOT (" + closedStatusSql(status) + ")))";
  }
  if (openValue) return sqlMoney(openValue) + " > 0";
  if (status) return "NOT (" + closedStatusSql(status) + ")";
  return "FALSE";
}

function dueDateSql(schema) {
  const req = hIdent(schema, "reqDate");
  const est = hIdent(schema, "estDel");
  if (req && est) return "COALESCE(" + sqlDate(req) + ", " + sqlDate(est) + ")";
  if (req) return sqlDate(req);
  if (est) return sqlDate(est);
  return null;
}

function dueRawSql(schema) {
  const req = hIdent(schema, "reqDate");
  const est = hIdent(schema, "estDel");
  if (req && est) {
    return "COALESCE(NULLIF(TRIM((" + req + ")::text), ''), NULLIF(TRIM((" + est + ")::text), ''))";
  }
  if (req) return "NULLIF(TRIM((" + req + ")::text), '')";
  if (est) return "NULLIF(TRIM((" + est + ")::text), '')";
  return "NULL";
}

/** Stock still due is open dollars. A non-closed $0 header is not presented as inbound still owed. */
function stillDuePredicate(schema) {
  const openValue = hIdent(schema, "openValue");
  if (openValue) return sqlMoney(openValue) + " > 0";
  return openPredicate(schema);
}

function lateAttentionDetail(overdueCount, row) {
  const pastN = row ? num(row.past_promise) : 0;
  const agedN = row ? num(row.aged_no_due) : 0;
  const parts = [];
  if (pastN > 0) parts.push(pastN + " past promise");
  if (agedN > 0) parts.push(agedN + " aged " + AGED_OPEN_DAYS + "+ days with no promise date");
  return (parts.length ? parts.join(", ") : overdueCount + " late open POs") + ". $0 open is not included.";
}

function emptyLateKpis() {
  return {
    overdueOpenPos: null,
    pastPromisePos: null,
    agedNoDuePos: null,
    pastPromiseValue: null,
    agedNoDueValue: null,
  };
}

function lateSplitKpis(overdueRows) {
  const row = overdueRows && overdueRows[0];
  if (!row) return emptyLateKpis();
  return {
    overdueOpenPos: numOrNull(row.overdue_count),
    pastPromisePos: numOrNull(row.past_promise),
    agedNoDuePos: numOrNull(row.aged_no_due),
    pastPromiseValue: numOrNull(row.past_promise_value),
    agedNoDueValue: numOrNull(row.aged_no_due_value),
  };
}

function vendorSql(schema) {
  const vendor = hIdent(schema, "vendor");
  const vendorNum = hIdent(schema, "vendorNum");
  if (vendor && vendorNum) return "COALESCE(" + sqlText(vendor, "") + ", " + sqlText(vendorNum, "Unknown") + ", 'Unknown')";
  if (vendor) return sqlText(vendor, "Unknown");
  if (vendorNum) return sqlText(vendorNum, "Unknown");
  return "'Unknown'";
}

/**
 * Match a vendor number, the PO/receipt name, or a whole word of that name.
 * Invoice vendor 00103 is "EATON CORPORATION" on the PO. A drill-through of "EATON"
 * must still find those orders. The word has to be at least 4 characters so short
 * tokens do not sweep every name. Tenant scope stays on the outer query.
 */
function vendorMatchSql(nameExpr: string | null, numExpr: string | null, paramIndex: number, rowAlias: string) {
  const parts: string[] = [];
  const param = "LOWER($" + paramIndex + ")";
  if (nameExpr) parts.push("LOWER(" + sqlText(nameExpr, "") + ") = " + param);
  if (numExpr) parts.push("LOWER(" + sqlText(numExpr, "") + ") = " + param);
  if (nameExpr) {
    const word = "REPLACE(REPLACE(LOWER($" + paramIndex + "), '%', ''), '_', '')";
    parts.push(
      "(char_length(TRIM($" +
        paramIndex +
        ")) >= 4 AND (' ' || LOWER(" +
        sqlText(nameExpr, "") +
        ") || ' ') LIKE ('% ' || " +
        word +
        " || ' %'))"
    );
  }
  if (nameExpr && rowAlias) {
    parts.push(
      "EXISTS (SELECT 1 FROM public.nte_invoice_d iv WHERE TRIM(iv.tenant_id::text) = TRIM(" +
        rowAlias +
        ".tenant_id::text) AND (LOWER(TRIM(iv.\"PRIMARY.VENDOR\")) = " +
        param +
        " OR LOWER(TRIM(iv.\"MAIN.VNAME\")) = " +
        param +
        ") AND LOWER(TRIM(iv.\"MAIN.VNAME\")) = LOWER(" +
        sqlText(nameExpr, "") +
        "))"
    );
  }
  if (!parts.length) return "FALSE";
  return "(" + parts.join(" OR ") + ")";
}

function purchasingTenantTags(q) {
  return resolveScopedTenantTags({
    companyTag: q && q.companyTag,
    tenantTags: q && q.tenantTags,
    tenantScope: q && (q.tenantScope || q.scope),
  });
}

function tenantAnd(alias, q, params) {
  const tags = purchasingTenantTags(q);
  params.push(tags);
  return " AND TRIM(" + alias + ".tenant_id::text) = ANY($" + params.length + "::text[])";
}

function receiptScopeAnd(alias, params, scope: ReceiptFeedScope) {
  const tags = scope.loadedTags.length ? scope.loadedTags : scope.scopedTags;
  params.push(tags);
  return " AND TRIM(" + alias + ".tenant_id::text) = ANY($" + params.length + "::text[])";
}

/** Per-tag EXISTS gate. hasReceipts is schema only; other tenants' rows do not count. */
export async function loadReceiptFeedScope(schema, q): Promise<ReceiptFeedScope> {
  const scopedTags = purchasingTenantTags(q);
  if (!schema || !schema.hasReceipts) {
    return classifyReceiptFeedScope({ hasTable: false, scopedTags: scopedTags, loadedTags: [] });
  }
  const rows = await runSql(
    "SELECT TRIM(t.tag) AS tag FROM unnest($1::text[]) AS t(tag) WHERE EXISTS (SELECT 1 FROM public.nte_po_receipts r WHERE TRIM(r.tenant_id::text) = TRIM(t.tag) LIMIT 1)",
    [scopedTags]
  );
  const loadedTags: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const tag = text(rows[i].tag);
    if (tag) loadedTags.push(tag);
  }
  return classifyReceiptFeedScope({ hasTable: true, scopedTags: scopedTags, loadedTags: loadedTags });
}

/** Tenant-scoped 0/1 for tests: 0 when this companyTag has no receipt rows. */
export async function countTenantReceiptRows(schema, q) {
  const scope = await loadReceiptFeedScope(schema, q);
  return scope.receiptFeedLoaded ? 1 : 0;
}

function receiptFeedRuleNote() {
  return NO_RECEIPT_DATA_LOADED + ". " + NO_RECEIPT_DATA_DETAIL;
}

function receiptFeedFields(scope: ReceiptFeedScope) {
  return {
    receiptFeedLoaded: scope.receiptFeedLoaded,
    receiptFeedMissingTags: scope.missingTags.slice(),
  };
}

function withReceiptNote(base: string, scope: ReceiptFeedScope) {
  const extra = scope.note;
  if (!extra) return base || "";
  const textNote = String(base || "").trim();
  if (!textNote) return extra;
  if (textNote.indexOf(extra) >= 0) return textNote;
  return textNote + " " + extra;
}

function receiptFeedAttention(scope?: ReceiptFeedScope) {
  if (scope && scope.receiptFeedLoaded && scope.missingTags.length) {
    return {
      id: "receipts-missing-tenants",
      title: receiptsMissingTitle(scope.missingTags),
      detail: RECEIPTS_EXCLUDE_NOTE,
      href: "/purchasing-dash/receipts",
    };
  }
  return {
    id: "no-receipt-data",
    title: NO_RECEIPT_DATA_LOADED,
    detail: NO_RECEIPT_DATA_DETAIL,
    href: "/purchasing-dash/receipts",
  };
}

function purchasingOverviewRuleNote(scope: ReceiptFeedScope) {
  const base =
    "Open purchase orders are still open. Year-to-date ordered uses the purchase-order date; year-to-date received uses receipts.";
  return withReceiptNote(base, scope);
}

function headerFilters(schema, q, startParam: number) {
  const parts: string[] = [];
  const params: any[] = [];
  let n = startParam;
  const tenantTags = purchasingTenantTags(q);
  parts.push("TRIM(h.tenant_id::text) = ANY($" + n + "::text[])");
  params.push(tenantTags);
  n += 1;
  const branchCol = hIdent(schema, "branch");
  if (q.branch && branchCol) {
    parts.push("COALESCE(NULLIF(TRIM((" + branchCol + ")::text), ''), 'Unknown') = $" + n);
    params.push(q.branch);
    n += 1;
  }
  if (q.vendor && (schema.h.vendor || schema.h.vendorNum)) {
    parts.push(vendorMatchSql(hIdent(schema, "vendor"), hIdent(schema, "vendorNum"), n, "h"));
    params.push(q.vendor);
    n += 1;
  }
  const buyerCol = hIdent(schema, "buyer");
  if (q.buyer && buyerCol) {
    parts.push("LOWER(" + sqlText(buyerCol, "Unknown") + ") = LOWER($" + n + ")");
    params.push(q.buyer);
    n += 1;
  }
  const whseCol = hIdent(schema, "whse");
  if (q.warehouse && whseCol) {
    parts.push("LOWER(" + sqlWhse(whseCol) + ") = LOWER($" + n + ")");
    params.push(q.warehouse);
    n += 1;
  }
  const poCol = hIdent(schema, "poNum");
  if (q.po && poCol) {
    parts.push("TRIM((" + poCol + ")::text) = TRIM($" + n + ")");
    params.push(q.po);
    n += 1;
  }
  if (q.q && poCol) {
    const likeParts = ["LOWER((" + poCol + ")::text) LIKE LOWER($" + n + ")"];
    const vendorCol = hIdent(schema, "vendor");
    if (vendorCol) likeParts.push("LOWER((" + vendorCol + ")::text) LIKE LOWER($" + n + ")");
    if (buyerCol) likeParts.push("LOWER((" + buyerCol + ")::text) LIKE LOWER($" + n + ")");
    parts.push("(" + likeParts.join(" OR ") + ")");
    params.push("%" + q.q + "%");
    n += 1;
  }
  return { sql: parts.length ? " AND " + parts.join(" AND ") : "", params, next: n };
}

function emptyWindows(q) {
  const w = executiveWindows(q.year, q.month);
  return {
    asOf: w.asOf,
    ytdStart: w.ytdStart,
    ytdEnd: w.ytdEnd,
    mtdStart: w.mtdStart,
    mtdEnd: w.mtdEnd,
    lytdStart: w.lytdStart,
    lytdEnd: w.lytdEnd,
  };
}

function emptyCatalogs() {
  return { vendors: [], buyers: [], warehouses: [] };
}

export async function loadPurchasingOverview(q, opts?) {
  q = { ...q, po: null, q: null };
  const coreOnly = !!(opts && opts.coreOnly);
  const schema = await loadPoSchema();
  const windows = emptyWindows(q);
  const todos = schema.todos.slice();
  if (!schema.hasHeader) {
    return {
      windows,
      catalogs: emptyCatalogs(),
      todos,
      ruleNote: todoNote(todos) || "Purchase-order data is not available for this company.",
      kpis: {
        openPoCount: null,
        openPoValue: null,
        orderedValueYtd: null,
        receivedValueYtd: null,
        pctLinesComplete: null,
        overdueOpenPos: null,
        pastPromisePos: null,
        agedNoDuePos: null,
        pastPromiseValue: null,
        agedNoDueValue: null,
      },
      topVendors: [],
      monthly: [],
      needsAttention: [],
      receiptFeedLoaded: false,
      receiptFeedMissingTags: [],
      kpiLabel: q.kpiLabel,
      vsLabel: q.vsLabel,
    };
  }

  const poCol = hIdent(schema, "poNum");
  const dateCol = hIdent(schema, "poDate");
  const openCol = hIdent(schema, "openValue");
  const totalCol = hIdent(schema, "totalValue");
  const loadedCol = hIdent(schema, "loadedAt");
  const dueCol = dueDateSql(schema);
  const vendorExpr = vendorSql(schema);
  const openPred = openPredicate(schema);
  const filt = headerFilters(schema, q, 1);
  const params = filt.params.slice();

  if (!poCol) todos.push("TODO(backend): nte_po_h PO number column missing; overview is empty.");

  let asOf = windows.asOf;
  if (loadedCol) {
    const loadedParams: any[] = [];
    const loadedRows = await runSql(
      "SELECT MAX(" + sqlBusinessDate(loadedCol) + ")::text as as_of FROM public.nte_po_h h WHERE 1=1" + tenantAnd("h", q, loadedParams),
      loadedParams
    );
    const loaded = isoDay(loadedRows[0] && loadedRows[0].as_of);
    if (loaded) asOf = capIsoToNyToday(loaded);
  }

  const openSelect =
    "SELECT COUNT(*)::int as open_count, " +
    (openCol ? "COALESCE(SUM(" + sqlMoney(openCol) + "), 0)" : "NULL") +
    " as open_value " +
    "FROM public.nte_po_h h WHERE " +
    openPred +
    filt.sql;

  const ytdParams = params.slice();
  const orderedScope = purchasingOrderedScope(q);
  let ytdSql =
    "SELECT " +
    (totalCol ? "COALESCE(SUM(" + sqlMoney(totalCol) + "), 0)" : "NULL") +
    " as ordered_ytd FROM public.nte_po_h h WHERE 1=1" +
    filt.sql;
  if (dateCol) {
    ytdSql += " AND " + sqlBetweenDates(sqlDate(dateCol), params.length + 1);
    ytdParams.push(orderedScope.start, orderedScope.end);
  } else {
    todos.push("TODO(backend): nte_po_h has no PO date; ordered YTD is null.");
    ytdSql = "SELECT NULL::numeric as ordered_ytd";
  }

  const prevParams = filt.params.slice();
  let prevSql =
    "SELECT " +
    (totalCol ? "COALESCE(SUM(" + sqlMoney(totalCol) + "), 0)" : "NULL") +
    " as ordered_prev FROM public.nte_po_h h WHERE 1=1" +
    filt.sql;
  if (dateCol) {
    prevSql += " AND " + sqlDate(dateCol) + " BETWEEN $" + (filt.params.length + 1) + "::date AND $" + (filt.params.length + 2) + "::date";
    prevParams.push(q.prevStart, q.prevEnd);
  } else {
    prevSql = "SELECT NULL::numeric as ordered_prev";
  }

  const poDateExpr = dateCol ? sqlDate(dateCol) : null;
  const latePred = lateOpenPredicateSql(dueCol, poDateExpr, AGED_OPEN_DAYS);
  const stillDue = stillDuePredicate(schema);
  const overdueParams = filt.params.slice();
  let overdueSql =
    "SELECT NULL::int as overdue_count, NULL::int as past_promise, NULL::int as aged_no_due, NULL::numeric as past_promise_value, NULL::numeric as aged_no_due_value";
  if (latePred !== "FALSE") {
    overdueSql =
      "SELECT " +
      lateOpenSplitSelectSql(dueCol, poDateExpr, AGED_OPEN_DAYS, openCol ? sqlMoney(openCol) : null) +
      " FROM public.nte_po_h h WHERE " +
      stillDue +
      " AND (" +
      latePred +
      ")" +
      filt.sql;
  }

  const catalogSql =
    "SELECT DISTINCT " +
    vendorExpr +
    " as vendor, " +
    (hIdent(schema, "buyer") ? sqlText(hIdent(schema, "buyer"), "") : "''") +
    " as buyer, " +
    (hIdent(schema, "whse") ? sqlWhse(hIdent(schema, "whse")) : "'Unknown'") +
    " as whse FROM public.nte_po_h h WHERE 1=1" +
    filt.sql +
    " LIMIT 2000";

  const vendorSqlText =
    poCol && (schema.h.vendor || schema.h.vendorNum)
      ? "SELECT " +
        vendorExpr +
        " as vendor, COUNT(*)::int as open_count, " +
        (openCol ? "COALESCE(SUM(" + sqlMoney(openCol) + "), 0)" : "0") +
        " as open_value FROM public.nte_po_h h WHERE " +
        openPred +
        filt.sql +
        " GROUP BY 1 ORDER BY open_value DESC NULLS LAST LIMIT " +
        TOP_VENDORS
      : "SELECT NULL::text as vendor, 0 as open_count, 0::numeric as open_value WHERE FALSE";

  const months = trailingScoreMonths(q.year, q.month, MONTHLY_MONTHS);
  const monthStart =
    months[0].year + "-" + (months[0].month < 10 ? "0" + months[0].month : String(months[0].month)) + "-01";

  let orderedMonthSql = "SELECT NULL::text as yearmonth, 0::numeric as ordered WHERE FALSE";
  const orderedMonthParams: any[] = [];
  if (dateCol && totalCol) {
    orderedMonthSql =
      "SELECT TO_CHAR(" +
      sqlDate(dateCol) +
      ", 'YYYY-MM') as yearmonth, COALESCE(SUM(" +
      sqlMoney(totalCol) +
      "), 0) as ordered FROM public.nte_po_h h WHERE " +
      sqlDate(dateCol) +
      " >= $1::date AND " +
      sqlDate(dateCol) +
      " <= $2::date" +
      headerFilters(schema, q, 3).sql +
      " GROUP BY 1";
    const extra = headerFilters(schema, q, 3);
    orderedMonthParams.push(monthStart, asOf);
    for (let i = 0; i < extra.params.length; i++) orderedMonthParams.push(extra.params[i]);
  }

  const recDate = rIdent(schema, "recDate");
  const recAmt = receiptAmountSql(schema);
  const recBranch = rIdent(schema, "branch");
  const recWhse = rIdent(schema, "whse");
  const recVendor = rIdent(schema, "vendor");
  const recVendorNum = rIdent(schema, "vendorNum");
  const receiptScope = await loadReceiptFeedScope(schema, q);
  const receiptFeedLoaded = receiptScope.receiptFeedLoaded;
  let receivedYtdSql = "SELECT NULL::numeric as received_ytd";
  const receivedYtdParams: any[] = [];
  let receivedPrevSql = "SELECT NULL::numeric as received_prev";
  const receivedPrevParams: any[] = [];
  let receivedMonthSql = "SELECT NULL::text as yearmonth, 0::numeric as received WHERE FALSE";
  const receivedMonthParams: any[] = [];
  let recentReceiptSql = "SELECT 0::int as recent_count";
  const recentReceiptParams: any[] = [];

  if (receiptFeedLoaded && recDate && recAmt) {
    const recFilt: string[] = [];
    const receivedScope = purchasingKpiBounds(q);
    recFilt.push(sqlBetweenDates(sqlDate(recDate), 1));
    receivedYtdParams.push(receivedScope.start, receivedScope.end);
    if (q.branch && recBranch) {
      recFilt.push("COALESCE(NULLIF(TRIM((" + recBranch + ")::text), ''), 'Unknown') = $" + (receivedYtdParams.length + 1));
      receivedYtdParams.push(q.branch);
    }
    if (q.warehouse && recWhse) {
      recFilt.push("LOWER(" + sqlWhse(recWhse) + ") = LOWER($" + (receivedYtdParams.length + 1) + ")");
      receivedYtdParams.push(q.warehouse);
    }
    if (q.vendor && (recVendor || recVendorNum)) {
      recFilt.push(vendorMatchSql(recVendor, recVendorNum, receivedYtdParams.length + 1, "r"));
      receivedYtdParams.push(q.vendor);
    }
    recFilt.push("TRIM(r.tenant_id::text) = ANY($" + (receivedYtdParams.length + 1) + "::text[])");
    receivedYtdParams.push(receiptScope.loadedTags);
    receivedYtdSql =
      "SELECT COALESCE(SUM(" + recAmt + "), 0) as received_ytd FROM public.nte_po_receipts r WHERE " + recFilt.join(" AND ");

    receivedPrevParams.push(q.prevStart, q.prevEnd);
    const recPrevFilt = recFilt.slice();
    recPrevFilt[0] = sqlDate(recDate) + " BETWEEN $1::date AND $2::date";
    if (q.branch && recBranch) receivedPrevParams.push(q.branch);
    if (q.warehouse && recWhse) receivedPrevParams.push(q.warehouse);
    if (q.vendor && (recVendor || recVendorNum)) receivedPrevParams.push(q.vendor);
    receivedPrevParams.push(receiptScope.loadedTags);
    receivedPrevSql =
      "SELECT COALESCE(SUM(" + recAmt + "), 0) as received_prev FROM public.nte_po_receipts r WHERE " + recPrevFilt.join(" AND ");

    receivedMonthParams.push(monthStart, asOf);
    const recMonthFilt = [
      sqlDate(recDate) + " >= $1::date",
      sqlDate(recDate) + " <= $2::date",
    ];
    if (q.branch && recBranch) {
      recMonthFilt.push("COALESCE(NULLIF(TRIM((" + recBranch + ")::text), ''), 'Unknown') = $" + (receivedMonthParams.length + 1));
      receivedMonthParams.push(q.branch);
    }
    recMonthFilt.push("TRIM(r.tenant_id::text) = ANY($" + (receivedMonthParams.length + 1) + "::text[])");
    receivedMonthParams.push(receiptScope.loadedTags);
    receivedMonthSql =
      "SELECT TO_CHAR(" +
      sqlDate(recDate) +
      ", 'YYYY-MM') as yearmonth, COALESCE(SUM(" +
      recAmt +
      "), 0) as received FROM public.nte_po_receipts r WHERE " +
      recMonthFilt.join(" AND ") +
      " GROUP BY 1";

    recentReceiptSql =
      "SELECT COUNT(*)::int as recent_count FROM public.nte_po_receipts r WHERE " +
      sqlDate(recDate) +
      " >= (" + QUOTE_DASHBOARD_TODAY_SQL + " - " + RECENT_RECEIPT_DAYS + ")" +
      receiptScopeAnd("r", recentReceiptParams, receiptScope);
  } else if (!receiptFeedLoaded) {
    todos.push("TODO(backend): received YTD is null until this tenant has nte_po_receipts rows.");
  } else {
    todos.push("TODO(backend): nte_po_receipts date/amount columns missing; received $ is null.");
  }

  let completeSql = "SELECT NULL::numeric as complete_n, NULL::numeric as line_n";
  const completeParams: any[] = [];
  if (schema.hasDetail && (schema.d.qtyOpen || schema.d.qtyRcv || schema.d.complete || (schema.d.qtyOrd && schema.d.qtyRcv))) {
    const qtyOpen = dIdent(schema, "qtyOpen");
    const qtyRcv = dIdent(schema, "qtyRcv");
    const qtyOrd = dIdent(schema, "qtyOrd");
    const complete = dIdent(schema, "complete");
    const doneParts: string[] = [];
    if (qtyOpen) doneParts.push(sqlMoney(qtyOpen) + " <= 0");
    if (qtyRcv && qtyOrd) doneParts.push(sqlMoney(qtyRcv) + " >= " + sqlMoney(qtyOrd) + " AND " + sqlMoney(qtyOrd) + " > 0");
    if (complete) {
      doneParts.push(
        "LOWER(TRIM((" + complete + ")::text)) IN ('y','1','c','complete','completed','closed','yes')"
      );
    }
    const doneExpr = doneParts.length ? "CASE WHEN " + doneParts.join(" OR ") + " THEN 1 ELSE 0 END" : "NULL";
    completeSql =
      "SELECT COALESCE(SUM(" +
      doneExpr +
      "), 0) as complete_n, COUNT(*)::numeric as line_n FROM public.nte_po_d d WHERE 1=1" +
      tenantAnd("d", q, completeParams);
  }

  if (coreOnly) {
    const [openRows, ytdRows, overdueRows, receivedYtdRows] = await Promise.all([
      runSql(openSelect, params),
      runSql(ytdSql, ytdParams),
      runSql(overdueSql, overdueParams),
      runSql(receivedYtdSql, receivedYtdParams),
    ]);
    const openCount = openRows[0] ? numOrNull(openRows[0].open_count) : null;
    const openValue = openCol && openRows[0] ? numOrNull(openRows[0].open_value) : null;
    const orderedYtd = dateCol && totalCol && ytdRows[0] ? numOrNull(ytdRows[0].ordered_ytd) : null;
    const receivedYtd =
      receiptFeedLoaded && recDate && recAmt && receivedYtdRows[0] ? numOrNull(receivedYtdRows[0].received_ytd) : null;
    const lateKpis = lateSplitKpis(overdueRows);
    const overdueCount = lateKpis.overdueOpenPos;
    const needsAttention = [];
    if (overdueCount != null && overdueCount > 0) {
      needsAttention.push({
        id: "overdue",
        title: "Late inbound POs",
        detail: lateAttentionDetail(overdueCount, overdueRows[0]),
        href: "/purchasing-dash/late-inbound",
      });
    }
    if (!receiptFeedLoaded || receiptScope.missingTags.length) needsAttention.push(receiptFeedAttention(receiptScope));
    return {
      partial: "core",
      windows: { ...windows, asOf },
      catalogs: emptyCatalogs(),
      todos,
      ruleNote: purchasingOverviewRuleNote(receiptScope),
      kpiLabel: q.kpiLabel,
      vsLabel: q.vsLabel,
      ...receiptFeedFields(receiptScope),
      kpis: {
        openPoCount: openCount,
        openPoValue: openValue,
        orderedValueYtd: orderedYtd,
        receivedValueYtd: receivedYtd,
        pctLinesComplete: null,
        ...lateKpis,
        orderedTrend: undefined,
        orderedTrendUp: undefined,
        receivedTrend: undefined,
        receivedTrendUp: undefined,
      },
      topVendors: [],
      monthly: [],
      needsAttention,
    };
  }

  const [
    openRows,
    ytdRows,
    prevRows,
    overdueRows,
    catalogRows,
    vendorRows,
    orderedMonthRows,
    receivedYtdRows,
    receivedPrevRows,
    receivedMonthRows,
    recentRows,
    completeRows,
  ] = await Promise.all([
    runSql(openSelect, params),
    runSql(ytdSql, ytdParams),
    runSql(prevSql, prevParams),
    runSql(overdueSql, overdueParams),
    runSql(catalogSql, params),
    runSql(vendorSqlText, params),
    runSql(orderedMonthSql, orderedMonthParams),
    runSql(receivedYtdSql, receivedYtdParams),
    runSql(receivedPrevSql, receivedPrevParams),
    runSql(receivedMonthSql, receivedMonthParams),
    runSql(recentReceiptSql, recentReceiptParams),
    runSql(completeSql, completeParams),
  ]);

  const openCount = openRows[0] ? numOrNull(openRows[0].open_count) : null;
  const openValue = openCol && openRows[0] ? numOrNull(openRows[0].open_value) : null;
  const orderedYtd = dateCol && totalCol && ytdRows[0] ? numOrNull(ytdRows[0].ordered_ytd) : null;
  const orderedPrev = dateCol && totalCol && prevRows[0] ? numOrNull(prevRows[0].ordered_prev) : null;
  const receivedYtd =
    receiptFeedLoaded && recDate && recAmt && receivedYtdRows[0] ? numOrNull(receivedYtdRows[0].received_ytd) : null;
  const receivedPrev =
    receiptFeedLoaded && recDate && recAmt && receivedPrevRows[0] ? numOrNull(receivedPrevRows[0].received_prev) : null;
  const lateKpis = lateSplitKpis(overdueRows);
  const overdueCount = lateKpis.overdueOpenPos;
  const completeN = completeRows[0] ? numOrNull(completeRows[0].complete_n) : null;
  const lineN = completeRows[0] ? numOrNull(completeRows[0].line_n) : null;
  const pctComplete = completeN == null || lineN == null ? null : clampRate(completeN, lineN);

  const orderedTrend = trendLabel(orderedYtd, orderedPrev, q.vsLabel);
  const receivedTrend = trendLabel(receivedYtd, receivedPrev, q.vsLabel);

  const orderedMap: Record<string, number> = {};
  for (let i = 0; i < orderedMonthRows.length; i++) {
    orderedMap[text(orderedMonthRows[i].yearmonth)] = num(orderedMonthRows[i].ordered);
  }
  const receivedMap: Record<string, number> = {};
  for (let i = 0; i < receivedMonthRows.length; i++) {
    receivedMap[text(receivedMonthRows[i].yearmonth)] = num(receivedMonthRows[i].received);
  }
  const monthly: { yearmonth: string; ordered: number; received: number | null }[] = [];
  for (let i = 0; i < months.length; i++) {
    const ym =
      months[i].year + "-" + (months[i].month < 10 ? "0" + months[i].month : String(months[i].month));
    monthly.push({
      yearmonth: ym,
      ordered: orderedMap[ym] || 0,
      received: receiptFeedLoaded ? receivedMap[ym] || 0 : null,
    });
  }

  const topVendors: { label: string; value: number; count: number }[] = [];
  for (let i = 0; i < vendorRows.length; i++) {
    topVendors.push({
      label: text(vendorRows[i].vendor, "Unknown"),
      value: num(vendorRows[i].open_value),
      count: num(vendorRows[i].open_count),
    });
  }

  const needsAttention: { id: string; title: string; detail: string; href: string }[] = [];
  if (overdueCount != null && overdueCount > 0) {
    needsAttention.push({
      id: "overdue",
      title: "Late inbound POs",
      detail: lateAttentionDetail(overdueCount, overdueRows[0]),
      href: "/purchasing-dash/late-inbound",
    });
  }
  const recentCount = recentRows[0] ? num(recentRows[0].recent_count) : 0;
  if (!receiptFeedLoaded || receiptScope.missingTags.length) {
    needsAttention.push(receiptFeedAttention(receiptScope));
  } else if (schema.hasReceipts && recDate && openCount != null && openCount > 0 && recentCount === 0) {
    needsAttention.push({
      id: "no-receipts",
      title: "No recent receipts",
      detail: "No PO receipts in the last " + RECENT_RECEIPT_DAYS + " days while POs are still open.",
      href: "/purchasing-dash/receipts",
    });
  }

  return {
    windows: { ...windows, asOf },
    catalogs: {
      vendors: uniqueSorted(labels(catalogRows, "vendor")),
      buyers: uniqueSorted(labels(catalogRows, "buyer")),
      warehouses: uniqueSorted(labels(catalogRows, "whse")),
    },
    todos,
    ...receiptFeedFields(receiptScope),
    ruleNote: purchasingOverviewRuleNote(receiptScope),
    kpiLabel: q.kpiLabel,
    vsLabel: q.vsLabel,
    kpis: {
      openPoCount: openCount,
      openPoValue: openValue,
      orderedValueYtd: orderedYtd,
      receivedValueYtd: receivedYtd,
      pctLinesComplete: pctComplete,
      ...lateKpis,
      orderedTrend: orderedTrend.text,
      orderedTrendUp: orderedTrend.up,
      receivedTrend: receivedTrend.text,
      receivedTrendUp: receivedTrend.up,
    },
    topVendors,
    monthly,
    needsAttention,
  };
}

function headerSelectList(schema) {
  const poCol = hIdent(schema, "poNum");
  const vendorExpr = vendorSql(schema);
  const buyerCol = hIdent(schema, "buyer");
  const branchCol = hIdent(schema, "branch");
  const whseCol = hIdent(schema, "whse");
  const dateCol = hIdent(schema, "poDate");
  const totalCol = hIdent(schema, "totalValue");
  const openCol = hIdent(schema, "openValue");
  const statusCol = hIdent(schema, "status");
  const dueCol = dueDateSql(schema);
  return {
    select:
      (poCol ? poCol + " as po_num" : "NULL::text as po_num") +
      ", " +
      vendorExpr +
      " as vendor, " +
      (buyerCol ? sqlText(buyerCol, "") : "''") +
      " as buyer, " +
      (branchCol ? sqlText(branchCol, "Unknown") : "'Unknown'") +
      " as branch, " +
      (whseCol ? sqlWhse(whseCol) : "'Unknown'") +
      " as whse, " +
      (dateCol ? sqlDate(dateCol) + "::text" : "NULL") +
      " as po_date, " +
      (dueCol ? dueCol + "::text" : "NULL") +
      " as due_date, " +
      (totalCol ? sqlMoney(totalCol) : "NULL") +
      " as total_value, " +
      (openCol ? sqlMoney(openCol) : "NULL") +
      " as open_value, " +
      (statusCol ? sqlText(statusCol, "") : "''") +
      " as status, " +
      (dateCol ? "GREATEST(0, " + QUOTE_DASHBOARD_TODAY_SQL + " - " + sqlDate(dateCol) + ")" : "NULL") +
      " as age_days",
    poCol,
    dateCol,
  };
}

function sortSql(key: string) {
  if (key === "po_num") return "po_num";
  if (key === "vendor") return "vendor";
  if (key === "buyer") return "buyer";
  if (key === "branch") return "branch";
  if (key === "whse") return "whse";
  if (key === "po_date") return "po_date";
  if (key === "total_value") return "total_value";
  if (key === "status") return "status";
  if (key === "age_days") return "age_days";
  return "open_value";
}

/** Full-set header totals. Aggregate subquery has no LIMIT and no DISTINCT OVER. */
export function buildPurchasingScopedListSql(opts) {
  const sumAlias = opts.sumAlias || "amount_sum";
  const distinctPo = opts.distinctPo !== false;
  return (
    "WITH scoped AS (SELECT " +
    opts.selectList +
    " FROM " +
    opts.fromSql +
    ") SELECT scoped.*, agg.total_rows, agg." +
    sumAlias +
    ", agg.po_count FROM scoped CROSS JOIN (" +
    "SELECT COUNT(*)::int as total_rows, " +
    (opts.sumExpr ? "COALESCE(SUM(" + opts.sumExpr + "), 0)" : "NULL") +
    " as " +
    sumAlias +
    ", " +
    (distinctPo ? "COUNT(DISTINCT NULLIF(TRIM(po_num), ''))" : "COUNT(*)") +
    " as po_count FROM scoped) agg ORDER BY " +
    opts.orderBy +
    " LIMIT " +
    opts.limit
  );
}

export function buildReceiptsListSql(opts) {
  return buildPurchasingScopedListSql({
    fromSql: "public.nte_po_receipts r WHERE " + (opts.whereSql || "1=1"),
    selectList: opts.selectList,
    sumExpr: opts.sumExpr,
    sumAlias: "received_sum",
    distinctPo: opts.distinctPo,
    orderBy: "rec_date DESC NULLS LAST",
    limit: opts.limit || RECEIPT_ROW_MAX,
  });
}

export async function loadOpenPos(q) {
  const schema = await loadPoSchema();
  const todos = schema.todos.slice();
  const receiptScope = await loadReceiptFeedScope(schema, q);
  const receiptFeedLoaded = receiptScope.receiptFeedLoaded;
  if (!schema.hasHeader) {
    return {
      todos,
      catalogs: emptyCatalogs(),
      rows: [],
      totals: { matching: 0, loaded: 0, openValue: null, poCount: 0 },
      detail: null,
      ...receiptFeedFields(receiptScope),
      ruleNote: todoNote(todos),
    };
  }
  const bits = headerSelectList(schema);
  const openPred = openPredicate(schema);
  const filt = headerFilters(schema, q, 1);
  let dateFilter = "";
  const params = filt.params.slice();
  if (q.yearInUrl && bits.dateCol) {
    dateFilter =
      " AND " +
      sqlDate(bits.dateCol) +
      " BETWEEN $" +
      (params.length + 1) +
      "::date AND $" +
      (params.length + 2) +
      "::date";
    params.push(q.startDate, q.endDate);
  }
  const sortKey = openSortKey(q.sort);
  const sortDir = openSortDir(q.sort);
  const listSql = buildPurchasingScopedListSql({
    fromSql: "public.nte_po_h h WHERE " + openPred + filt.sql + dateFilter,
    selectList: bits.select,
    sumExpr: schema.h.openValue ? "open_value" : null,
    sumAlias: "open_sum",
    distinctPo: Boolean(bits.poCol),
    orderBy: sortSql(sortKey) + " " + sortDir + " NULLS LAST",
    limit: OPEN_ROW_MAX,
  });
  const rows = await runSql(listSql, params);
  const matching = rows[0] ? num(rows[0].total_rows) : 0;
  const openSum = rows[0] ? numOrNull(rows[0].open_sum) : null;
  const poCount = rows[0] ? num(rows[0].po_count) : 0;
  const out: any[] = [];
  for (let i = 0; i < rows.length; i++) {
    out.push({
      poNum: text(rows[i].po_num),
      vendor: text(rows[i].vendor, "Unknown"),
      buyer: text(rows[i].buyer),
      branch: text(rows[i].branch, "Unknown"),
      whse: text(rows[i].whse, "Unknown"),
      poDate: isoDay(rows[i].po_date),
      dueDate: isoDay(rows[i].due_date),
      totalValue: numOrNull(rows[i].total_value),
      openValue: numOrNull(rows[i].open_value),
      status: text(rows[i].status),
      ageDays: numOrNull(rows[i].age_days),
    });
  }

  const catalogSql =
    "SELECT DISTINCT " +
    vendorSql(schema) +
    " as vendor, " +
    (hIdent(schema, "buyer") ? sqlText(hIdent(schema, "buyer"), "") : "''") +
    " as buyer, " +
    (hIdent(schema, "whse") ? sqlWhse(hIdent(schema, "whse")) : "'Unknown'") +
    " as whse FROM public.nte_po_h h WHERE " +
    openPred +
    filt.sql +
    " LIMIT 2000";
  const catalogs = await runSql(catalogSql, filt.params);

  let detail = null;
  if (q.po) detail = await loadPoDetail(schema, q.po, q, receiptScope);

  return {
    todos,
    catalogs: {
      vendors: uniqueSorted(labels(catalogs, "vendor")),
      buyers: uniqueSorted(labels(catalogs, "buyer")),
      warehouses: uniqueSorted(labels(catalogs, "whse")),
    },
    rows: out,
    totals: {
      matching,
      loaded: out.length,
      openValue: schema.h.openValue ? openSum : null,
      poCount,
    },
    detail,
    ...receiptFeedFields(receiptScope),
    ruleNote: withReceiptNote(
      "Open purchase orders are still open or not marked closed, complete, or cancelled. " + todoNote(todos),
      receiptScope
    ),
  };
}

async function loadPoDetail(schema, po: string, q, receiptScope: ReceiptFeedScope) {
  const todos: string[] = [];
  const poCol = hIdent(schema, "poNum");
  if (!poCol) return { header: null, lines: [], receipts: [], todos: ["TODO(backend): cannot load PO detail without a PO number column."] };
  const bits = headerSelectList(schema);
  const headerParams = [po];
  // Newest parsed PO date in the already-bound tenant scope; tenant + PO# break ties.
  const headerOrder =
    (bits.dateCol ? sqlDate(bits.dateCol) + " DESC NULLS LAST, " : "") +
    "TRIM(h.tenant_id::text), TRIM((" +
    poCol +
    ")::text)";
  const headerRows = await runSql(
    "SELECT " +
      bits.select +
      ", TRIM(h.tenant_id::text) as tenant_id FROM public.nte_po_h h WHERE TRIM((" +
      poCol +
      ")::text) = TRIM($1)" +
      tenantAnd("h", q, headerParams) +
      " ORDER BY " +
      headerOrder +
      " LIMIT 1",
    headerParams
  );
  const tenantId = headerRows[0] ? text(headerRows[0].tenant_id) : "";
  const receiptFeedLoaded = owningTenantReceiptLoaded(receiptScope, tenantId);
  const header = headerRows[0]
    ? {
        poNum: text(headerRows[0].po_num),
        vendor: text(headerRows[0].vendor, "Unknown"),
        buyer: text(headerRows[0].buyer),
        branch: text(headerRows[0].branch),
        whse: text(headerRows[0].whse),
        poDate: isoDay(headerRows[0].po_date),
        dueDate: isoDay(headerRows[0].due_date),
        totalValue: numOrNull(headerRows[0].total_value),
        openValue: numOrNull(headerRows[0].open_value),
        status: text(headerRows[0].status),
        ageDays: numOrNull(headerRows[0].age_days),
        tenantId: tenantId,
      }
    : null;

  let lines: any[] = [];
  if (schema.hasDetail && schema.d.poNum) {
    const dPo = dIdent(schema, "poNum");
    const sourceCols = pickPoLineSourceColumns(schema.dCols || []);
    const select = sourceCols.length
      ? sourceCols.map(function (col) {
          return "d." + qi(col) + " as " + qi(col);
        }).join(", ")
      : "NULL as prod";
    const lineParams = [po];
    const lineSql =
      "SELECT " +
      select +
      " FROM public.nte_po_d d WHERE TRIM((" +
      dPo +
      ")::text) = TRIM($1)" +
      tenantAnd("d", q, lineParams) +
      " LIMIT 500";
    const lineRows = await runSql(lineSql, lineParams);
    lines = mapPoDetailLines(lineRows, { whse: header && header.whse });
  } else {
    todos.push("TODO(backend): nte_po_d missing; PO lines unavailable.");
  }

  let receipts: any[] = [];
  if (receiptFeedLoaded && schema.hasReceipts && schema.r.poNum) {
    receipts = await loadReceiptRows(schema, { po: po, limit: 500, q: q });
  } else if (!receiptFeedLoaded) {
    todos.push(NO_RECEIPT_DATA_LOADED);
  } else {
    todos.push("TODO(backend): nte_po_receipts missing; PO receipts unavailable.");
  }

  return { header, lines, receipts, todos, receiptFeedLoaded: !!receiptFeedLoaded };
}

async function loadReceiptRows(schema, opts) {
  const recPo = rIdent(schema, "poNum");
  const recDate = rIdent(schema, "recDate");
  const rcvng = rIdent(schema, "rcvngNum");
  const prod = rIdent(schema, "prod");
  const qty = rIdent(schema, "qty");
  const extAmt = receiptAmountSql(schema);
  const vendor = rIdent(schema, "vendor");
  const vendorNum = rIdent(schema, "vendorNum");
  const branch = rIdent(schema, "branch");
  const whse = rIdent(schema, "whse");
  const ap = rIdent(schema, "apInvoice");
  const parts: string[] = ["1=1"];
  const params: any[] = [];
  let n = 1;
  if (opts.po && recPo) {
    parts.push("TRIM((" + recPo + ")::text) = TRIM($" + n + ")");
    params.push(opts.po);
    n += 1;
  }
  const qq = opts.q;
  if (qq) {
    if (recDate && opts.kpiStart && opts.kpiEnd) {
      parts.push(sqlDate(recDate) + " BETWEEN $" + n + "::date AND $" + (n + 1) + "::date");
      params.push(opts.kpiStart, opts.kpiEnd);
      n += 2;
    } else if (recDate && qq.yearInUrl) {
      parts.push(sqlDate(recDate) + " BETWEEN $" + n + "::date AND $" + (n + 1) + "::date");
      params.push(qq.startDate, qq.endDate);
      n += 2;
    }
    if (qq.branch && branch) {
      parts.push("COALESCE(NULLIF(TRIM((" + branch + ")::text), ''), 'Unknown') = $" + n);
      params.push(qq.branch);
      n += 1;
    }
    if (qq.warehouse && whse) {
      parts.push("LOWER(" + sqlWhse(whse) + ") = LOWER($" + n + ")");
      params.push(qq.warehouse);
      n += 1;
    }
    if (qq.vendor && (vendor || vendorNum)) {
      parts.push(vendorMatchSql(vendor, vendorNum, n, "r"));
      params.push(qq.vendor);
      n += 1;
    }
    if (qq.q) {
      const like = "LOWER($" + n + ")";
      const likes: string[] = [];
      if (recPo) likes.push("LOWER((" + recPo + ")::text) LIKE " + like);
      if (prod) likes.push("LOWER((" + prod + ")::text) LIKE " + like);
      if (rcvng) likes.push("LOWER((" + rcvng + ")::text) LIKE " + like);
      if (likes.length) {
        parts.push("(" + likes.join(" OR ") + ")");
        params.push("%" + qq.q + "%");
        n += 1;
      }
    }
  }
  const receiptTags = purchasingTenantTags({
    companyTag: (qq && qq.companyTag) || opts.companyTag,
    tenantTags: (qq && qq.tenantTags) || opts.tenantTags,
    tenantScope: (qq && (qq.tenantScope || qq.scope)) || opts.tenantScope || opts.scope,
  });
  parts.push("TRIM(r.tenant_id::text) = ANY($" + n + "::text[])");
  params.push(receiptTags);
  const selectList =
    (recDate ? sqlDate(recDate) + "::text" : "NULL") +
    " as rec_date, " +
    (recPo ? recPo + " as po_num" : "NULL as po_num") +
    ", " +
    (rcvng ? rcvng + " as rcvng_num" : "NULL as rcvng_num") +
    ", " +
    (prod ? prod + " as prod" : "NULL as prod") +
    ", " +
    (qty ? sqlMoney(qty) : "NULL") +
    " as qty, " +
    (extAmt ? extAmt : "NULL") +
    " as ext, " +
    (vendor ? sqlText(vendor, "Unknown") : "'Unknown'") +
    " as vendor, " +
    (branch ? sqlText(branch, "Unknown") : "'Unknown'") +
    " as branch, " +
    (whse ? sqlWhse(whse) : "'Unknown'") +
    " as whse, " +
    (ap ? ap + " as ap_invoice" : "NULL as ap_invoice");
  const sqlTextQuery = buildReceiptsListSql({
    selectList: selectList,
    whereSql: parts.join(" AND "),
    sumExpr: extAmt ? "ext" : null,
    distinctPo: Boolean(recPo),
    limit: opts.limit,
  });
  const rows = await runSql(sqlTextQuery, params);
  const out: any[] = [];
  for (let i = 0; i < rows.length; i++) {
    out.push({
      recDate: isoDay(rows[i].rec_date),
      poNum: text(rows[i].po_num),
      rcvngNum: text(rows[i].rcvng_num),
      prod: text(rows[i].prod),
      qty: numOrNull(rows[i].qty),
      ext: numOrNull(rows[i].ext),
      vendor: text(rows[i].vendor, "Unknown"),
      branch: text(rows[i].branch, "Unknown"),
      whse: text(rows[i].whse, "Unknown"),
      apInvoice: text(rows[i].ap_invoice),
      totalRows: num(rows[i].total_rows),
      receivedSum: numOrNull(rows[i].received_sum),
      poCount: num(rows[i].po_count),
    });
  }
  return out;
}

function receiptQuery(q, scope: ReceiptFeedScope) {
  if (!scope.loadedTags.length) return q;
  return Object.assign({}, q, {
    tenantTags: scope.loadedTags,
    tenantScope: { tenantTags: scope.loadedTags },
  });
}

export async function loadReceipts(q) {
  const schema = await loadPoSchema();
  const todos = schema.todos.slice();
  const windows = emptyWindows(q);
  const receiptScope = await loadReceiptFeedScope(schema, q);
  const receiptFeedLoaded = receiptScope.receiptFeedLoaded;
  if (!receiptFeedLoaded) {
    return {
      windows,
      todos,
      catalogs: emptyCatalogs(),
      kpis: unloadedReceiptKpis(),
      monthly: [],
      rows: [],
      totals: { matching: 0, loaded: 0, totalValue: null, poCount: 0 },
      ...receiptFeedFields(receiptScope),
      ruleNote: receiptFeedRuleNote(),
    };
  }
  const recQ = receiptQuery(q, receiptScope);
  const recDate = rIdent(schema, "recDate");
  const recAmt = receiptAmountSql(schema);
  const recPo = rIdent(schema, "poNum");
  if (!recDate) todos.push("TODO(backend): nte_po_receipts has no receipt date; MTD/YTD receipts are null.");

  const mtd = executiveWindows(q.year, q.month);
  const rows = await loadReceiptRows(schema, { q: recQ, limit: RECEIPT_ROW_MAX, kpiStart: q.yearInUrl ? q.startDate : mtd.ytdStart, kpiEnd: q.yearInUrl ? q.endDate : mtd.ytdEnd });
  const matching = rows[0] ? rows[0].totalRows : 0;
  const receivedSum = rows[0] ? rows[0].receivedSum : null;
  const poCount = rows[0] ? rows[0].poCount : 0;

  async function spanAgg(start: string, end: string) {
    if (!recDate) return { count: null, value: null, pos: null };
    const parts = [sqlDate(recDate) + " BETWEEN $1::date AND $2::date"];
    const params: any[] = [start, end];
    const branch = rIdent(schema, "branch");
    const vendor = rIdent(schema, "vendor");
    const vendorNum = rIdent(schema, "vendorNum");
    const whse = rIdent(schema, "whse");
    if (q.branch && branch) {
      parts.push("COALESCE(NULLIF(TRIM((" + branch + ")::text), ''), 'Unknown') = $" + (params.length + 1));
      params.push(q.branch);
    }
    if (q.vendor && (vendor || vendorNum)) {
      parts.push(vendorMatchSql(vendor, vendorNum, params.length + 1, "r"));
      params.push(q.vendor);
    }
    if (q.warehouse && whse) {
      parts.push("LOWER(" + sqlWhse(whse) + ") = LOWER($" + (params.length + 1) + ")");
      params.push(q.warehouse);
    }
    parts.push("TRIM(r.tenant_id::text) = ANY($" + (params.length + 1) + "::text[])");
    params.push(receiptScope.loadedTags);
    const sqlAgg =
      "SELECT COUNT(*)::int as n, " +
      (recAmt ? "COALESCE(SUM(" + recAmt + "), 0)" : "NULL") +
      " as amt, " +
      (recPo ? "COUNT(DISTINCT TRIM((" + recPo + ")::text))" : "NULL") +
      " as pos FROM public.nte_po_receipts r WHERE " +
      parts.join(" AND ");
    const r = await runSql(sqlAgg, params);
    return {
      count: r[0] ? numOrNull(r[0].n) : null,
      value: recAmt && r[0] ? numOrNull(r[0].amt) : null,
      pos: recPo && r[0] ? numOrNull(r[0].pos) : null,
    };
  }

  const mtdAgg = await spanAgg(mtd.mtdStart, mtd.mtdEnd);
  const ytdAgg = await spanAgg(mtd.ytdStart, mtd.ytdEnd);

  let avgLead: number | null = null;
  const hPo = hIdent(schema, "poNum");
  const hDate = hIdent(schema, "poDate");
  if (schema.hasHeader && recPo && recDate && hPo && hDate) {
    const leadParams: any[] = [];
    const leadSql =
      "SELECT AVG(x.lead)::numeric as avg_lead FROM (" +
      " SELECT MIN(" +
      sqlDate(recDate) +
      ") - " +
      sqlDate(hDate) +
      " as lead FROM public.nte_po_h h INNER JOIN public.nte_po_receipts r ON TRIM((" +
        recPo +
      ")::text) = TRIM((" +
      hPo +
      ")::text) WHERE " +
      sqlDate(hDate) +
      " IS NOT NULL" +
      tenantAnd("h", q, leadParams) +
      receiptScopeAnd("r", leadParams, receiptScope) +
      " GROUP BY " +
      hPo +
      ", " +
      sqlDate(hDate) +
      ") x WHERE x.lead IS NOT NULL";
    const leadRows = await runSql(leadSql, leadParams);
    avgLead = leadRows[0] ? numOrNull(leadRows[0].avg_lead) : null;
  } else {
    todos.push("TODO(backend): avg PO→first-receipt days needs po_date on nte_po_h and rec_date on nte_po_receipts.");
  }

  const months = trailingScoreMonths(q.year, q.month, MONTHLY_MONTHS);
  const monthStart =
    months[0].year + "-" + (months[0].month < 10 ? "0" + months[0].month : String(months[0].month)) + "-01";
  let monthly: { yearmonth: string; received: number; count: number }[] = [];
  if (recDate) {
    const monthParams = [monthStart, mtd.asOf];
    const monthRows = await runSql(
      "SELECT TO_CHAR(" +
        sqlDate(recDate) +
        ", 'YYYY-MM') as yearmonth, COUNT(*)::int as n, " +
        (recAmt ? "COALESCE(SUM(" + recAmt + "), 0)" : "0") +
        " as amt FROM public.nte_po_receipts r WHERE " +
        sqlDate(recDate) +
        " >= $1::date AND " +
        sqlDate(recDate) +
        " <= $2::date" +
        receiptScopeAnd("r", monthParams, receiptScope) +
        " GROUP BY 1",
      monthParams
    );
    const map: Record<string, { received: number; count: number }> = {};
    for (let i = 0; i < monthRows.length; i++) {
      map[text(monthRows[i].yearmonth)] = { received: num(monthRows[i].amt), count: num(monthRows[i].n) };
    }
    for (let i = 0; i < months.length; i++) {
      const ym = months[i].year + "-" + (months[i].month < 10 ? "0" + months[i].month : String(months[i].month));
      monthly.push({ yearmonth: ym, received: (map[ym] && map[ym].received) || 0, count: (map[ym] && map[ym].count) || 0 });
    }
  }

  const catalogs = {
    vendors: uniqueSorted(labels(rows, "vendor")),
    buyers: [],
    warehouses: uniqueSorted(labels(rows, "whse")),
  };

  return {
    windows: { ...windows, asOf: mtd.asOf },
    todos,
    catalogs,
    kpis: {
      mtdCount: mtdAgg.count,
      mtdValue: mtdAgg.value,
      ytdCount: ytdAgg.count,
      ytdValue: ytdAgg.value,
      distinctPos: ytdAgg.pos,
      avgLeadDays: avgLead,
    },
    monthly,
    rows,
    totals: { matching, loaded: rows.length, totalValue: recAmt ? receivedSum : null, poCount },
    ...receiptFeedFields(receiptScope),
    ruleNote: withReceiptNote("Receipt rows from posted purchase-order receipts. " + todoNote(todos), receiptScope),
  };
}

export async function loadVendors(q) {
  q = { ...q, po: null, q: null };
  const kpiLabel = purchasingKpiBounds(q).label;
  const schema = await loadPoSchema();
  const todos = schema.todos.slice();
  const receiptScope = await loadReceiptFeedScope(schema, q);
  const receiptFeedLoaded = receiptScope.receiptFeedLoaded;
  if (!schema.hasHeader) {
    return {
      todos,
      rows: [],
      catalogs: emptyCatalogs(),
      kpiLabel,
      ...receiptFeedFields(receiptScope),
      ruleNote: todoNote(todos),
    };
  }
  const vendorExpr = vendorSql(schema);
  const openCol = hIdent(schema, "openValue");
  const totalCol = hIdent(schema, "totalValue");
  const dateCol = hIdent(schema, "poDate");
  const dueCol = dueDateSql(schema);
  const openPred = openPredicate(schema);
  const filt = headerFilters(schema, { ...q, vendor: null }, 1);

  const openSql =
    "SELECT " +
    vendorExpr +
    " as vendor, COUNT(*)::int as open_count, " +
    (openCol ? "COALESCE(SUM(" + sqlMoney(openCol) + "), 0)" : "NULL") +
    " as open_value FROM public.nte_po_h h WHERE " +
    openPred +
    filt.sql +
    " GROUP BY 1";
  const openRows = await runSql(openSql, filt.params);

  let orderedSql = "SELECT NULL::text as vendor, NULL::numeric as ordered WHERE FALSE";
  const orderedParams = filt.params.slice();
  if (dateCol && totalCol) {
    orderedSql =
      "SELECT " +
      vendorExpr +
      " as vendor, COALESCE(SUM(" +
      sqlMoney(totalCol) +
      "), 0) as ordered FROM public.nte_po_h h WHERE " +
      sqlDate(dateCol) +
      " BETWEEN $" +
      (filt.params.length + 1) +
      "::date AND $" +
      (filt.params.length + 2) +
      "::date" +
      filt.sql +
      " GROUP BY 1";
    const vendorOrdered = purchasingKpiBounds(q);
    orderedParams.push(vendorOrdered.start, vendorOrdered.end);
  }
  const orderedRows = await runSql(orderedSql, orderedParams);

  const latePredVendor = lateOpenPredicateSql(dueCol, dateCol ? sqlDate(dateCol) : null, AGED_OPEN_DAYS);
  let overdueSql = "SELECT NULL::text as vendor, 0 as overdue WHERE FALSE";
  if (latePredVendor !== "FALSE") {
    overdueSql =
      "SELECT " +
      vendorExpr +
      " as vendor, COUNT(*)::int as overdue FROM public.nte_po_h h WHERE " +
      stillDuePredicate(schema) +
      " AND (" +
      latePredVendor +
      ")" +
      filt.sql +
      " GROUP BY 1";
  }
  const overdueRows = await runSql(overdueSql, filt.params);

  const recAmt = receiptAmountSql(schema);
  const recDate = rIdent(schema, "recDate");
  const recVendor = rIdent(schema, "vendor");
  let receivedRows: any[] = [];
  // Received YTD: parsed receipt date, q.kpiStart..q.kpiEnd, loaded tags, mapped ext.
  if (receiptFeedLoaded && recAmt && recDate && recVendor) {
    const recParams = [q.kpiStart, q.kpiEnd];
    receivedRows = await runSql(
      "SELECT " +
        sqlText(recVendor, "Unknown") +
        " as vendor, TRIM(r.tenant_id::text) as tenant_id, COALESCE(SUM(" +
        recAmt +
        "), 0) as received FROM public.nte_po_receipts r WHERE " +
        sqlDate(recDate) +
        " BETWEEN $1::date AND $2::date" +
        receiptScopeAnd("r", recParams, receiptScope) +
        " GROUP BY 1, 2",
      recParams
    );
  }

  const hPo = hIdent(schema, "poNum");
  const hDate = hIdent(schema, "poDate");
  const recPo = rIdent(schema, "poNum");
  let leadRows: any[] = [];
  if (receiptFeedLoaded && schema.hasHeader && recPo && recDate && hPo && hDate) {
    const vendorLeadParams: any[] = [];
    leadRows = await runSql(
      "SELECT x.vendor as vendor, AVG(x.lead)::numeric as avg_lead FROM (" +
        " SELECT " +
        vendorExpr +
        " as vendor, MIN(" +
        sqlDate(recDate) +
        ") - " +
        sqlDate(hDate) +
        " as lead FROM public.nte_po_h h INNER JOIN public.nte_po_receipts r ON TRIM((" +
        recPo +
        ")::text) = TRIM((" +
        hPo +
        ")::text) WHERE " +
        sqlDate(hDate) +
        " IS NOT NULL" +
        tenantAnd("h", q, vendorLeadParams) +
        receiptScopeAnd("r", vendorLeadParams, receiptScope) +
        " GROUP BY " +
        vendorExpr +
        ", " +
        hPo +
        ", " +
        sqlDate(hDate) +
        ") x GROUP BY 1",
      vendorLeadParams
    );
  }

  let completeRows: any[] = [];
  if (schema.hasDetail && schema.d.poNum && hPo) {
    const dPo = dIdent(schema, "poNum");
    const qtyOpen = dIdent(schema, "qtyOpen");
    const qtyRcv = dIdent(schema, "qtyRcv");
    const qtyOrd = dIdent(schema, "qtyOrd");
    const complete = dIdent(schema, "complete");
    const doneParts: string[] = [];
    if (qtyOpen) doneParts.push(sqlMoney(qtyOpen) + " <= 0");
    if (qtyRcv && qtyOrd) doneParts.push(sqlMoney(qtyRcv) + " >= " + sqlMoney(qtyOrd) + " AND " + sqlMoney(qtyOrd) + " > 0");
    if (complete) doneParts.push("LOWER(TRIM((" + complete + ")::text)) IN ('y','1','c','complete','completed','closed','yes')");
    const doneExpr = doneParts.length ? "CASE WHEN " + doneParts.join(" OR ") + " THEN 1 ELSE 0 END" : "0";
    const vendorCompleteParams: any[] = [];
    completeRows = await runSql(
      "SELECT " +
        vendorExpr +
        " as vendor, SUM(" +
        doneExpr +
        ") as complete_n, COUNT(*)::numeric as line_n FROM public.nte_po_d d INNER JOIN public.nte_po_h h ON TRIM((" +
        dPo +
        ")::text) = TRIM((" +
        hPo +
        ")::text) WHERE 1=1" +
        tenantAnd("d", q, vendorCompleteParams) +
        tenantAnd("h", q, vendorCompleteParams) +
        " GROUP BY 1",
      vendorCompleteParams
    );
  }

  const vendorTagRows = await runSql(
    "SELECT " +
      vendorExpr +
      " as vendor, TRIM(h.tenant_id::text) as tenant_id FROM public.nte_po_h h WHERE 1=1" +
      filt.sql +
      " GROUP BY 1, 2",
    filt.params
  );
  const vendorOwningTags = collectVendorOwningTags(vendorTagRows, receivedRows);

  function bag(rows, key, field) {
    const map: Record<string, number> = {};
    for (let i = 0; i < rows.length; i++) {
      map[text(rows[i].vendor, "Unknown")] = num(rows[i][field]);
    }
    return map;
  }
  function bagSum(rows, field) {
    const map: Record<string, number> = {};
    for (let i = 0; i < rows.length; i++) {
      const v = text(rows[i].vendor, "Unknown");
      map[v] = (map[v] || 0) + num(rows[i][field]);
    }
    return map;
  }
  const openCount = bag(openRows, "vendor", "open_count");
  const openValue = bag(openRows, "vendor", "open_value");
  const ordered = bag(orderedRows, "vendor", "ordered");
  const received = bagSum(receivedRows, "received");
  const overdue = bag(overdueRows, "vendor", "overdue");
  const lead = bag(leadRows, "vendor", "avg_lead");
  const completeN = bag(completeRows, "vendor", "complete_n");
  const lineN = bag(completeRows, "vendor", "line_n");

  const names: string[] = [];
  function addNames(rows) {
    for (let i = 0; i < rows.length; i++) {
      const v = text(rows[i].vendor, "Unknown");
      if (v && names.indexOf(v) < 0) names.push(v);
    }
  }
  addNames(openRows);
  addNames(orderedRows);
  addNames(receivedRows);
  names.sort();

  const out: any[] = [];
  for (let i = 0; i < names.length && i < VENDOR_ROW_MAX; i++) {
    const v = names[i];
    const rowFeedLoaded = owningTenantReceiptLoaded(receiptScope, vendorOwningTags[v]);
    out.push({
      vendor: v,
      tenantTags: (vendorOwningTags[v] || []).slice(),
      receiptFeedLoaded: rowFeedLoaded,
      openCount: openCount[v] || 0,
      openValue: schema.h.openValue ? openValue[v] || 0 : null,
      orderedYtd: schema.h.totalValue && schema.h.poDate ? ordered[v] || 0 : null,
      receivedYtd: rowFeedLoaded && recAmt ? received[v] || 0 : null,
      avgLeadDays: rowFeedLoaded && lead[v] != null ? lead[v] : null,
      pctComplete: lineN[v] ? clampRate(completeN[v] || 0, lineN[v]) : null,
      completeCount: completeN[v] || 0,
      lineCount: lineN[v] || 0,
      overdueOpens: latePredVendor !== "FALSE" ? overdue[v] || 0 : null,
    });
  }
  out.sort(function (a, b) {
    return num(b.openValue) - num(a.openValue);
  });

  return {
    todos,
    rows: out,
    catalogs: { vendors: names.slice(), buyers: [], warehouses: [] },
    kpiLabel,
    ...receiptFeedFields(receiptScope),
    ruleNote: withReceiptNote(
      "Vendor rollup from purchase orders, plus receipts and lines when present. " + todoNote(todos),
      receiptScope
    ),
  };
}

export async function loadLateInbound(q) {
  const schema = await loadPoSchema();
  const todos = schema.todos.slice();
  if (!schema.hasHeader) {
    return { todos, rows: [], catalogs: emptyCatalogs(), totals: { matching: 0, loaded: 0, openValue: null, poCount: 0 }, ruleNote: todoNote(todos) };
  }
  const dueCol = dueDateSql(schema);
  const dateCol = hIdent(schema, "poDate");
  if (!dueCol && !dateCol) {
    todos.push("TODO(backend): no request/est_del/po_date on nte_po_h; late inbound is empty.");
    return { todos, rows: [], catalogs: emptyCatalogs(), totals: { matching: 0, loaded: 0, openValue: null, poCount: 0 }, ruleNote: todoNote(todos) };
  }
  const bits = headerSelectList(schema);
  const filt = headerFilters(schema, q, 1);
  const poDateExpr = dateCol ? sqlDate(dateCol) : null;
  const latePred = lateOpenPredicateSql(dueCol, poDateExpr, AGED_OPEN_DAYS);
  const stillDue = stillDuePredicate(schema);
  const lateSelect =
    bits.select +
    ", TRIM(h.tenant_id::text) as tenant_id, " +
    dueRawSql(schema) +
    " as due_raw, CASE WHEN " +
    (dueCol ? "(" + dueCol + ") IS NULL" : "TRUE") +
    " THEN 'aged_no_date' ELSE 'past_promise' END as late_reason";
  const sqlTextQuery = buildPurchasingScopedListSql({
    fromSql: "public.nte_po_h h WHERE " + stillDue + " AND (" + latePred + ")" + filt.sql,
    selectList: lateSelect,
    sumExpr: schema.h.openValue ? "open_value" : null,
    sumAlias: "open_sum",
    distinctPo: Boolean(bits.poCol),
    orderBy: "due_date ASC NULLS LAST, age_days DESC NULLS LAST",
    limit: LATE_ROW_MAX,
  });
  const rows = await runSql(sqlTextQuery, filt.params);
  const matching = rows[0] ? num(rows[0].total_rows) : 0;
  const openSum = rows[0] ? numOrNull(rows[0].open_sum) : null;
  const poCount = rows[0] ? num(rows[0].po_count) : 0;
  const out: any[] = [];
  for (let i = 0; i < rows.length; i++) {
    const openValue = numOrNull(rows[i].open_value);
    const parsedDue = isoDay(rows[i].due_date);
    const rawDue = text(rows[i].due_raw);
    let lateReason = text(rows[i].late_reason);
    if (!parsedDue && rawDue) lateReason = "date_unread";
    const whyLate =
      lateReason === "past_promise"
        ? "Past promise"
        : lateReason === "date_unread"
          ? "Date on file, not confirmed"
          : "Aged " + AGED_OPEN_DAYS + "+ days, no promise date";
    out.push({
      poNum: text(rows[i].po_num),
      tenantId: text(rows[i].tenant_id),
      vendor: text(rows[i].vendor, "Unknown"),
      buyer: text(rows[i].buyer),
      branch: text(rows[i].branch, "Unknown"),
      whse: text(rows[i].whse, "Unknown"),
      poDate: isoDay(rows[i].po_date),
      dueDate: parsedDue || rawDue,
      whyLate,
      totalValue: numOrNull(rows[i].total_value),
      openValue,
      status: text(rows[i].status),
      ageDays: numOrNull(rows[i].age_days),
    });
  }

  let lineRows: any[] = [];
  const listedPairs = listedPoPairs(out);
  const dPo = dIdent(schema, "poNum");
  if (schema.hasDetail && dPo && listedPairs.length) {
    const lateCols = pickLateInboundLineColumns(schema.dCols || []);
    const pairTags: string[] = [];
    const pairPos: string[] = [];
    for (let p = 0; p < listedPairs.length; p++) {
      pairTags.push(listedPairs[p].tenant);
      pairPos.push(listedPairs[p].poNum);
    }
    // Pair arrays, then tenantAnd as $3. Later header counts still use filt.params.
    const lineParams = [pairTags, pairPos];
    tenantAnd("d", q, lineParams);
    lineParams[2] = trimLateLineTenantBind(lineParams[2]);
    const lineSql = buildLateInboundLineSql({
      dPo: dPo,
      prod: lateCols.prod,
      qtySql: lateLineQtySql(lateCols.qtyOpen),
      lineNum: lateCols.lineNum,
      limit: LATE_LINE_ROW_MAX,
    });
    lineRows = completeLateLineRows(await runSql(lineSql, lineParams), LATE_LINE_ROW_MAX).rows;
  }

  const linesByKey = aggregateLateLinesByKey(lineRows);
  for (let i = 0; i < out.length; i++) {
    const painted = overlayLateLineDisplay(linesByKey[lateLineKey(out[i].tenantId, out[i].poNum)] || null);
    out[i].qtyOpen = painted.qtyOpen;
    out[i].products = painted.products;
  }

  let pastPromise = 0;
  let agedNoDue = 0;
  let pastPromiseValue = null;
  let agedNoDueValue = null;
  let zeroOpenExcluded = 0;
  if (latePred !== "FALSE") {
    const splitRows = await runSql(
      "SELECT " +
        lateOpenSplitSelectSql(
          dueCol,
          poDateExpr,
          AGED_OPEN_DAYS,
          schema.h.openValue ? sqlMoney(hIdent(schema, "openValue")) : null
        ) +
        " FROM public.nte_po_h h WHERE " +
        stillDue +
        " AND (" +
        latePred +
        ")" +
        filt.sql,
      filt.params
    );
    pastPromise = splitRows[0] ? num(splitRows[0].past_promise) : 0;
    agedNoDue = splitRows[0] ? num(splitRows[0].aged_no_due) : 0;
    pastPromiseValue = splitRows[0] ? numOrNull(splitRows[0].past_promise_value) : null;
    agedNoDueValue = splitRows[0] ? numOrNull(splitRows[0].aged_no_due_value) : null;
    const openValueCol = hIdent(schema, "openValue");
    const statusCol = hIdent(schema, "status");
    if (openValueCol && statusCol) {
      const zeroRows = await runSql(
        "SELECT COUNT(*)::int as n FROM public.nte_po_h h WHERE NOT (" +
          closedStatusSql(statusCol) +
          ") AND " +
          sqlMoney(openValueCol) +
          " <= 0 AND (" +
          latePred +
          ")" +
          filt.sql,
        filt.params
      );
      zeroOpenExcluded = zeroRows[0] ? num(zeroRows[0].n) : 0;
    }
  }

  return {
    todos,
    rows: out,
    catalogs: {
      vendors: uniqueSorted(labels(out, "vendor")),
      buyers: uniqueSorted(labels(out, "buyer")),
      warehouses: uniqueSorted(labels(out, "whse")),
    },
    totals: {
      matching,
      loaded: out.length,
      openValue: schema.h.openValue ? openSum : null,
      poCount,
      pastPromise,
      agedNoDue,
      pastPromiseValue,
      agedNoDueValue,
    },
    zeroOpenExcluded,
    ruleNote:
      "Past promise = open dollars and a promise/request date already before today. " +
      "No promise date = open dollars and PO age past " +
      AGED_OPEN_DAYS +
      " days. POs with $0 header open dollars are left off this list. " +
      todoNote(todos),
  };
}

/** Full-set totals without DISTINCT window aggregates (Postgres rejects those). */
export function buildOrderedPosListSql(opts) {
  return buildPurchasingScopedListSql({
    fromSql: "public.nte_po_h h WHERE 1=1" + (opts.filtSql || "") + (opts.dateFilter || ""),
    selectList: opts.selectList,
    sumExpr: opts.sumExpr,
    sumAlias: "ordered_sum",
    distinctPo: opts.distinctPo,
    orderBy: sortSql(opts.sortKey || "open_value") + " " + (opts.sortDir || "DESC") + " NULLS LAST",
    limit: OPEN_ROW_MAX,
  });
}

export async function loadOrderedPos(q) {
  const schema = await loadPoSchema();
  const todos = schema.todos.slice();
  const scope = purchasingOrderedScope(q);
  if (!schema.hasHeader) {
    return {
      todos,
      catalogs: emptyCatalogs(),
      rows: [],
      totals: { matching: 0, loaded: 0, totalValue: null, poCount: 0 },
      ruleNote: todoNote(todos),
      scope,
    };
  }
  const bits = headerSelectList(schema);
  const filt = headerFilters(schema, q, 1);
  const params = filt.params.slice();
  let dateFilter = "";
  if (bits.dateCol) {
    dateFilter = " AND " + sqlBetweenDates(sqlDate(bits.dateCol), params.length + 1);
    params.push(scope.start, scope.end);
  } else {
    todos.push("TODO(backend): nte_po_h has no PO date; ordered drill-through is empty.");
  }
  const sortKey = openSortKey(q.sort);
  const sortDir = openSortDir(q.sort);
  const listSql = buildOrderedPosListSql({
    selectList: bits.select,
    filtSql: filt.sql,
    dateFilter: dateFilter,
    sortKey: sortKey,
    sortDir: sortDir,
    sumExpr: schema.h.totalValue ? "total_value" : null,
    distinctPo: Boolean(bits.poCol),
  });
  const rows = bits.dateCol ? await runSql(listSql, params) : [];
  const matching = rows[0] ? num(rows[0].total_rows) : 0;
  const orderedSum = rows[0] ? numOrNull(rows[0].ordered_sum) : null;
  const poCount = rows[0] ? num(rows[0].po_count) : 0;
  const out: any[] = [];
  for (let i = 0; i < rows.length; i++) {
    out.push({
      poNum: text(rows[i].po_num),
      vendor: text(rows[i].vendor, "Unknown"),
      buyer: text(rows[i].buyer),
      branch: text(rows[i].branch, "Unknown"),
      whse: text(rows[i].whse, "Unknown"),
      poDate: isoDay(rows[i].po_date),
      dueDate: isoDay(rows[i].due_date),
      totalValue: numOrNull(rows[i].total_value),
      openValue: numOrNull(rows[i].open_value),
      status: text(rows[i].status),
      ageDays: numOrNull(rows[i].age_days),
    });
  }

  return {
    todos,
    catalogs: emptyCatalogs(),
    rows: out,
    totals: {
      matching,
      loaded: out.length,
      totalValue: schema.h.totalValue ? orderedSum : null,
      poCount,
    },
    scope,
    ruleNote: "Ordered $ uses purchase-order date in the same MTD/YTD window as the overview card. " + todoNote(todos),
  };
}

