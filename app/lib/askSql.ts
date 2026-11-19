// @ts-nocheck
import { getActiveSalesmanScope } from "./auth/salesmanScopeAls";
import { SALESMAN_NONE_SENTINEL } from "./auth/userTypes";
import { sqlTouchesReceipts, unloadedAskReceiptSqlResult } from "./receiptFeed";

const ALLOWED_TABLES = new Set([
  "nte_invoice_h",
  "nte_invoice_d",
  "public.nte_invoice_h",
  "public.nte_invoice_d",
  "nte_so_h",
  "nte_so_d",
  "public.nte_so_h",
  "public.nte_so_d",
  "nte_quotes_h",
  "nte_quotes_d",
  "public.nte_quotes_h",
  "public.nte_quotes_d",
  "nte_quotes_converted",
  "public.nte_quotes_converted",
  "nte_accounting_open_ar",
  "public.nte_accounting_open_ar",
  "nte_accounting_payments_ar",
  "public.nte_accounting_payments_ar",
  "nte_accounting_invoice_paid",
  "public.nte_accounting_invoice_paid",
  "nte_accounting_open_ap",
  "public.nte_accounting_open_ap",
  "nte_accounting_payments_ap",
  "public.nte_accounting_payments_ap",
  "nte_glb",
  "public.nte_glb",
  "nte_gl_group",
  "public.nte_gl_group",
  "nte_inventory_value",
  "public.nte_inventory_value",
  "nte_inventory_status",
  "public.nte_inventory_status",
  "nte_po_h",
  "public.nte_po_h",
  "nte_po_d",
  "public.nte_po_d",
  "nte_po_receipts",
  "public.nte_po_receipts",
]);

const BLOCKED = /\b(insert|update|delete|drop|alter|truncate|create|grant|revoke|copy|call|do|execute|vacuum|comment|listen|notify|load|into|pg_sleep|dblink|information_schema|pg_catalog)\b/i;

export function assertSafeSelect(raw: string) {
  let query = raw.trim().replace(/;+\s*$/g, "");
  if (!query) {
    throw new Error("Empty SQL");
  }
  if (query.includes(";")) {
    throw new Error("Multiple SQL statements are not allowed");
  }
  if (!/^\s*select\b/i.test(query)) {
    throw new Error("Only SELECT queries are allowed");
  }
  if (BLOCKED.test(query)) {
    throw new Error("That SQL is not allowed");
  }

  const tables: string[] = [];
  const tableRe = /\b(?:from|join)\s+(public\.)?([a-zA-Z0-9_]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = tableRe.exec(query)) !== null) {
    tables.push(`${match[1] || ""}${match[2]}`.toLowerCase());
  }
  if (tables.length === 0) {
    throw new Error("Query must read invoice, open order, quote, AR, AP, GL, inventory, operations, or purchasing tables");
  }
  for (const table of tables) {
    if (!ALLOWED_TABLES.has(table)) {
      throw new Error(`Table ${table} is not allowed`);
    }
  }

  if (!/\blimit\s+\d+\b/i.test(query)) {
    query += " LIMIT 75";
  } else {
    query = query.replace(/\blimit\s+(\d+)\b/i, (_m, n) => `LIMIT ${Math.min(Number(n) || 75, 75)}`);
  }
  return query;
}

function salesmanWrapperSql(table: string) {
  const scope = getActiveSalesmanScope();
  if (!scope || scope.mode !== "forced") return "";
  const raw = Array.isArray(scope.assignedCodes) && scope.assignedCodes.length
    ? scope.assignedCodes
    : [SALESMAN_NONE_SENTINEL];
  const codes = raw
    .map(function (code) {
      return String(code || "").replace(/'/g, "''");
    })
    .filter(Boolean);
  if (!codes.length) return "";
  const list = codes
    .map(function (code) {
      return "'" + String(code).toLowerCase() + "'";
    })
    .join(",");
  if (/^nte_invoice_h$|^nte_so_h$|^nte_quotes_h$/i.test(table)) {
    return " AND LOWER(NULLIF(TRIM(slsman), '')) IN (" + list + ")";
  }
  if (/^nte_accounting_open_ar$/i.test(table)) {
    return " AND LOWER(NULLIF(TRIM(slsmn), '')) IN (" + list + ")";
  }
  return "";
}

export function applyNteTenantWrappers(query: string, companyTag: string) {
  const safe = String(companyTag || "").replace(/'/g, "''");
  if (!safe) return query;
  // TODO(v2): later IN (selected company tags) for combined reporting. Do not implement IN lists in v1.
  return query.replace(
    /\b(FROM|JOIN)\s+(public\.)?(nte_[a-zA-Z0-9_]+)\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)/gi,
    function (_m, kw, pub, table, alias) {
      const schema = pub || "public.";
      let extra = /^nte_invoice_d$/i.test(table)
        ? " AND TRIM(\"PROD\") IS DISTINCT FROM 'SP'"
        : "";
      extra += salesmanWrapperSql(table);
      return (
        kw +
        " (SELECT * FROM " +
        schema +
        table +
        " WHERE TRIM(tenant_id::text) = '" +
        safe +
        "'" +
        extra +
        ") " +
        alias
      );
    }
  );
}

/**
 * Allowlisted Ask SELECT. If the query reads nte_po_receipts and this tenant
 * has 0 rows, return the unloaded-feed note instead of COUNT/SUM 0.
 */
export async function runAskSelect(
  raw: string,
  companyTag: string,
  exec: (sql: string, params?: unknown[]) => Promise<unknown[]>
) {
  const query = assertSafeSelect(raw);
  const wrapped = applyNteTenantWrappers(query, companyTag);
  if (sqlTouchesReceipts(query)) {
    const tag = String(companyTag || "").trim();
    const probe = await exec(
      "SELECT 1 FROM public.nte_po_receipts r WHERE TRIM(r.tenant_id::text) = ANY($1::text[]) LIMIT 1",
      [tag ? [tag] : []]
    );
    if (!probe || !probe.length) {
      return unloadedAskReceiptSqlResult(tag ? [tag] : []);
    }
  }
  return { ok: true, rows: await exec(wrapped), feed_loaded: true, receiptFeedLoaded: true };
}
