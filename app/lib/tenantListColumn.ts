/** Client-safe helpers for combined-only tenant columns and keys. */

export function showTenantColumn(rows: Array<{ tenant?: string }> | null | undefined): boolean {
  return !!(rows && rows.some((row) => row && typeof row.tenant === "string" && row.tenant.trim()));
}

export function tenantListColumns(rows: Array<{ tenant?: string }> | null | undefined): { key: string; label: string }[] {
  if (!showTenantColumn(rows)) return [];
  return [{ key: "tenant", label: "Tenant" }];
}

export function drillTenant(row: { tenant?: string } | null | undefined): { tenant?: string } {
  const tag = row && row.tenant ? String(row.tenant).trim() : "";
  return tag ? { tenant: tag } : {};
}

export function rowEntityKey(row: { tenant?: string } | null | undefined, code: string, extra?: string): string {
  return [row && row.tenant ? String(row.tenant).trim() : "", String(code || ""), extra || ""].join("|");
}
