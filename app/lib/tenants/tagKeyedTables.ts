/**
 * Single source of truth for tables keyed by company tag (not tenants.id).
 * A tenant tag rename is allowed only when EVERY table here has zero rows
 * for the old tag. NTE_* is SELECT COUNT only — never write.
 *
 * Key columns were verified against a prod-cloned non-prod information_schema
 * snapshot (not assumed from names). terms_csv and y_b_gl_finrep store the
 * tag in tenant_id, not company_tag. nte_customer / nte_contacts / nte_product
 * and crm_activities use tenant_id uuid (tenants.id) and are not tag-keyed.
 */

export type TagKeyColumn = "tenant_id" | "company_tag";

export type TagKeyedCategory = "nte" | "crm" | "collections" | "other";

export type TagKeyedTable = {
  table: string;
  keyColumn: TagKeyColumn;
  category: TagKeyedCategory;
  /**
   * Probe via to_regclass first. Missing in some DBs
   * (CRM overlays, optional extracts, terms_csv / y_b_gl_finrep).
   */
  optional: boolean;
};

export type TagKeyedSchemaColumn = {
  table_name: string;
  column_name: TagKeyColumn;
  data_type: string;
};

const NTE_TABLES = [
  "nte_invoice_h",
  "nte_invoice_d",
  "nte_accounting_open_ar",
  "nte_accounting_open_ap",
  "nte_accounting_invoice_paid",
  "nte_accounting_payments_ar",
  "nte_accounting_payments_ap",
  "nte_inventory_value",
  "nte_inventory_status",
  "nte_inventory_transfers",
  "nte_so_h",
  "nte_so_d",
  "nte_quotes_h",
  "nte_quotes_d",
  "nte_quotes_converted",
  "nte_po_h",
  "nte_po_d",
  "nte_po_receipts",
  "nte_po_links",
  "nte_glb",
  "nte_gl_group",
  "nte_terms",
] as const;

const CRM_TABLES = [
  "crm_territories",
  "crm_account_assignments",
  "crm_account_assignment_history",
  "crm_contact_overrides",
  "crm_mailbox_connections",
] as const;

const COLLECTION_TABLES = [
  "collection_letter_assignments",
  "collection_letter_sends",
  "collection_chase_pauses",
] as const;

const OTHER_TABLES: Array<{ table: string; keyColumn: TagKeyColumn }> = [
  { table: "import_health_snapshots", keyColumn: "company_tag" },
  { table: "terms_csv", keyColumn: "tenant_id" },
  { table: "y_b_gl_finrep", keyColumn: "tenant_id" },
];

function nteRow(table: string): TagKeyedTable {
  return {
    table: table,
    keyColumn: "tenant_id",
    category: "nte",
    optional: true,
  };
}

function crmRow(table: string): TagKeyedTable {
  return {
    table: table,
    keyColumn: "tenant_id",
    category: "crm",
    optional: true,
  };
}

function collectionRow(table: string): TagKeyedTable {
  return {
    table: table,
    keyColumn: "company_tag",
    category: "collections",
    optional: true,
  };
}

export const TAG_KEYED_TABLES: TagKeyedTable[] = ([] as TagKeyedTable[])
  .concat(NTE_TABLES.map(nteRow))
  .concat(CRM_TABLES.map(crmRow))
  .concat(COLLECTION_TABLES.map(collectionRow))
  .concat(
    OTHER_TABLES.map(function (row) {
      return {
        table: row.table,
        keyColumn: row.keyColumn,
        category: "other" as TagKeyedCategory,
        optional: true,
      };
    })
  );

export const TAG_KEYED_TABLE_NAMES: string[] = TAG_KEYED_TABLES.map(function (row) {
  return row.table;
});

export const TAG_LOCKED_REASON =
  "This tag cannot change because warehouse or app data already uses it.";

/**
 * Optional CRM overlay not present on the warehouse snapshot. Still probed
 * with to_regclass so a populated overlay cannot be orphaned.
 */
export const TAG_KEYED_SCHEMA_EXTRAS = ["crm_mailbox_connections"];

/**
 * Discovers every public base table that stores a company-tag-like value:
 * company_tag text (except tenants), nte_ or crm_ tenant_id text, and the
 * known extracts terms_csv / y_b_gl_finrep. SELECT-only. UUID tenant_id
 * (tenants.id) is excluded on purpose.
 */
export const TAG_KEYED_SCHEMA_DISCOVERY_SQL = [
  "SELECT c.table_name, c.column_name, c.data_type",
  "FROM information_schema.columns c",
  "JOIN information_schema.tables t",
  "  ON t.table_schema = c.table_schema AND t.table_name = c.table_name",
  "WHERE c.table_schema = 'public'",
  "  AND t.table_type = 'BASE TABLE'",
  "  AND (",
  "    (c.column_name = 'company_tag'",
  "      AND c.data_type IN ('text', 'character varying')",
  "      AND c.table_name <> 'tenants')",
  "    OR (",
  "      c.column_name = 'tenant_id'",
  "      AND c.data_type IN ('text', 'character varying')",
  "      AND (",
  "        c.table_name LIKE 'nte_%'",
  "        OR c.table_name LIKE 'crm_%'",
  "        OR c.table_name IN ('terms_csv', 'y_b_gl_finrep')",
  "      )",
  "    )",
  "  )",
  "ORDER BY c.table_name, c.column_name",
].join("\n");

/**
 * Documented information_schema snapshot of every company-tag-like column.
 * Verified on a prod-cloned non-prod schema. Tests fail when TAG_KEYED_TABLES
 * is missing a row from this list or probes the wrong column.
 */
export const TAG_KEYED_SCHEMA_COLUMNS: TagKeyedSchemaColumn[] = [
  { table_name: "collection_chase_pauses", column_name: "company_tag", data_type: "text" },
  { table_name: "collection_letter_assignments", column_name: "company_tag", data_type: "text" },
  { table_name: "collection_letter_sends", column_name: "company_tag", data_type: "text" },
  { table_name: "crm_account_assignment_history", column_name: "tenant_id", data_type: "text" },
  { table_name: "crm_account_assignments", column_name: "tenant_id", data_type: "text" },
  { table_name: "crm_contact_overrides", column_name: "tenant_id", data_type: "text" },
  { table_name: "crm_territories", column_name: "tenant_id", data_type: "text" },
  { table_name: "import_health_snapshots", column_name: "company_tag", data_type: "text" },
  { table_name: "nte_accounting_invoice_paid", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_accounting_open_ap", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_accounting_open_ar", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_accounting_payments_ap", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_accounting_payments_ar", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_gl_group", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_glb", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_inventory_status", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_inventory_transfers", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_inventory_value", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_invoice_d", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_po_d", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_po_h", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_po_links", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_po_receipts", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_quotes_converted", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_quotes_d", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_quotes_h", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_so_d", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_so_h", column_name: "tenant_id", data_type: "text" },
  { table_name: "nte_terms", column_name: "tenant_id", data_type: "text" },
  { table_name: "terms_csv", column_name: "tenant_id", data_type: "text" },
  { table_name: "y_b_gl_finrep", column_name: "tenant_id", data_type: "text" },
];

const TABLE_NAME_RE = /^[a-z][a-z0-9_]*$/;

export function isKnownTagKeyedTable(name: string): boolean {
  const table = String(name || "").trim().toLowerCase();
  for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
    if (TAG_KEYED_TABLES[i].table === table) return true;
  }
  return false;
}

export function assertSafeTableIdent(name: string): string {
  const table = String(name || "").trim().toLowerCase();
  if (!TABLE_NAME_RE.test(table)) throw new Error("Invalid table name");
  return table;
}

export function tagEqualsSql(aliasColumn: string): string {
  return "TRIM(" + aliasColumn + "::text) = $1";
}

export function tagKeyColumnSql(row: TagKeyedTable): "company_tag" | "tenant_id" {
  return row.keyColumn === "company_tag" ? "company_tag" : "tenant_id";
}

/**
 * Compare information_schema rows to TAG_KEYED_TABLES.
 * Returns a list of gaps (missing tables or wrong key column). Empty = complete.
 */
export function tagKeyedGapsFromSchema(
  rows: Array<{ table_name?: unknown; column_name?: unknown }>
): string[] {
  const listed: Record<string, TagKeyColumn> = {};
  for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
    listed[TAG_KEYED_TABLES[i].table] = TAG_KEYED_TABLES[i].keyColumn;
  }
  const gaps: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const table = String(rows[i].table_name || "").trim().toLowerCase();
    const column = String(rows[i].column_name || "").trim().toLowerCase();
    if (!table || table === "tenants") continue;
    if (column !== "tenant_id" && column !== "company_tag") continue;
    if (!listed[table]) {
      gaps.push(table + " (" + column + ") missing from TAG_KEYED_TABLES");
      continue;
    }
    if (listed[table] !== column) {
      gaps.push(table + " probed as " + listed[table] + " but schema has " + column);
    }
  }
  return gaps;
}

/**
 * plpgsql snippet: to_regclass + SELECT COUNT(*). Never writes.
 * Lookup errors (EXECUTE failure or NULL count) refuse the rename.
 * Missing optional tables (to_regclass NULL) are skipped — they cannot hold rows.
 */
export function tagFootprintProbeSql(row: TagKeyedTable): string {
  const table = assertSafeTableIdent(row.table);
  const col = tagKeyColumnSql(row);
  return (
    "v_rel := to_regclass('public." +
    table +
    "');\n" +
    "IF v_rel IS NOT NULL THEN\n" +
    "  BEGIN\n" +
    "    EXECUTE format('SELECT COUNT(*)::bigint FROM %s WHERE TRIM(" +
    col +
    "::text) = $1', v_rel)\n" +
    "      INTO v_n USING v_old_tag;\n" +
    "  EXCEPTION WHEN OTHERS THEN\n" +
    "    RAISE EXCEPTION 'TAG_LOOKUP_FAILED';\n" +
    "  END;\n" +
    "  IF v_n IS NULL THEN\n" +
    "    RAISE EXCEPTION 'TAG_LOOKUP_FAILED';\n" +
    "  END IF;\n" +
    "  IF v_n <> 0 THEN\n" +
    "    RAISE EXCEPTION 'TAG_HAS_DATA:" +
    table +
    "';\n" +
    "  END IF;\n" +
    "END IF;\n"
  );
}

export function allTagFootprintProbeSql(): string {
  let out = "";
  for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
    out += tagFootprintProbeSql(TAG_KEYED_TABLES[i]);
  }
  return out;
}

export function toRegclassSelectSql(): string {
  const parts: string[] = [];
  for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
    const table = assertSafeTableIdent(TAG_KEYED_TABLES[i].table);
    parts.push("to_regclass('public." + table + "') IS NOT NULL AS " + table);
  }
  return "SELECT " + parts.join(", ");
}

export function countTagRowsSql(row: TagKeyedTable): string {
  const table = assertSafeTableIdent(row.table);
  const col = tagKeyColumnSql(row);
  return (
    "SELECT COUNT(*)::int AS n FROM public." +
    table +
    " WHERE TRIM(" +
    col +
    "::text) = $1"
  );
}

/** COUNT subquery against the locked tenant's current company_tag. Identifiers only. */
export function countTagRowsForLockedSql(row: TagKeyedTable): string {
  const table = assertSafeTableIdent(row.table);
  const col = tagKeyColumnSql(row);
  return (
    "(SELECT COUNT(*)::bigint FROM public." +
    table +
    " WHERE TRIM(" +
    col +
    "::text) = TRIM((SELECT company_tag FROM locked))) AS " +
    table
  );
}
