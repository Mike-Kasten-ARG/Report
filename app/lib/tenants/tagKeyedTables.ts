/**
 * Single source of truth for tables keyed by company tag (not tenants.id).
 * A tenant tag rename is allowed only when EVERY table here has zero rows
 * for the old tag. NTE_* is SELECT EXISTS / LIMIT 1 only — never write.
 */

export type TagKeyColumn = "tenant_id" | "company_tag";

export type TagKeyedCategory = "nte" | "crm" | "collections" | "other";

export type TagKeyedTable = {
  table: string;
  keyColumn: TagKeyColumn;
  category: TagKeyedCategory;
  /**
   * Probe via to_regclass first. Missing in some prod DBs
   * (CRM overlays, optional extracts, terms_csv / y_b_gl_finrep).
   */
  optional: boolean;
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
  "nte_so_h",
  "nte_so_d",
  "nte_quotes_h",
  "nte_quotes_d",
  "nte_quotes_converted",
  "nte_po_h",
  "nte_po_d",
  "nte_po_receipts",
  "nte_glb",
  "nte_gl_group",
  "nte_customer",
  "nte_contacts",
] as const;

const CRM_TABLES = [
  "crm_territories",
  "crm_account_assignments",
  "crm_account_assignment_history",
  "crm_contact_overrides",
  "crm_activities",
  "crm_mailbox_connections",
] as const;

const COLLECTION_TABLES = [
  "collection_letter_assignments",
  "collection_letter_sends",
  "collection_chase_pauses",
] as const;

const OTHER_TABLES: Array<{ table: string; keyColumn: TagKeyColumn }> = [
  { table: "import_health_snapshots", keyColumn: "company_tag" },
  { table: "terms_csv", keyColumn: "company_tag" },
  { table: "y_b_gl_finrep", keyColumn: "company_tag" },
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

/** plpgsql snippet: to_regclass + SELECT EXISTS … LIMIT 1. Never writes. */
export function tagFootprintProbeSql(row: TagKeyedTable): string {
  const table = assertSafeTableIdent(row.table);
  const col = row.keyColumn === "company_tag" ? "company_tag" : "tenant_id";
  return (
    "v_rel := to_regclass('public." +
    table +
    "');\n" +
    "IF v_rel IS NOT NULL THEN\n" +
    "  EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE TRIM(" +
    col +
    "::text) = $1 LIMIT 1)', v_rel)\n" +
    "    INTO v_hit USING v_old_tag;\n" +
    "  IF v_hit THEN\n" +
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

export function existsLimit1Sql(row: TagKeyedTable): string {
  const table = assertSafeTableIdent(row.table);
  const col = row.keyColumn === "company_tag" ? "company_tag" : "tenant_id";
  return (
    "SELECT EXISTS (SELECT 1 FROM public." +
    table +
    " WHERE TRIM(" +
    col +
    "::text) = $1 LIMIT 1) AS hit"
  );
}

export function companyTagAliases(opts: {
  liveTag?: string | null;
  jwtTag?: string | null;
}): Record<string, string> {
  const live = String(opts.liveTag || "").trim();
  const jwt = String(opts.jwtTag || "").trim();
  const out: Record<string, string> = {};
  if (live && jwt && live.toLowerCase() !== jwt.toLowerCase()) {
    out[jwt.toLowerCase()] = live;
  }
  return out;
}

export function remapCompanyTag(value: unknown, aliases: Record<string, string> | null | undefined): string {
  const raw = String(value == null ? "" : value).trim();
  if (!raw || !aliases) return raw;
  const mapped = aliases[raw.toLowerCase()];
  return mapped || raw;
}

export function remapSalesmanPairTag(
  token: unknown,
  aliases: Record<string, string> | null | undefined
): string {
  const raw = String(token == null ? "" : token).trim();
  if (!raw || !aliases) return raw;
  const idx = raw.indexOf(":");
  if (idx <= 0 || idx >= raw.length - 1) return raw;
  const tag = raw.slice(0, idx).trim();
  const code = raw.slice(idx + 1).trim();
  if (!tag || !code) return raw;
  const mapped = aliases[tag.toLowerCase()];
  if (!mapped) return raw;
  return mapped + ":" + code;
}
