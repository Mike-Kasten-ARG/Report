import { asText, getArSql } from "./sql";
import type { ArTenantRow } from "./types";

export async function listArTenants(): Promise<ArTenantRow[]> {
  const sql = getArSql();
  const rows = await sql`
    SELECT id, name
    FROM public.tenants
    WHERE active IS TRUE
      AND deleted_at IS NULL
    ORDER BY name
  `;
  const out: ArTenantRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    out.push({ id: asText(rows[i].id), name: asText(rows[i].name) });
  }
  return out;
}
