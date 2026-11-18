/**
 * Pure planning for Master Settings CRM salesman admin.
 * DB reads/writes live in crmSalesmanAdminStore.ts — do not rewrite book-scope APIs.
 * Manager = full tenant (no manager→reps map). Master = is_master / role=master (stores slsman='*').
 */

import { todoSetupMessage } from "./setupHttpCopy";
import {
  MASTER_SLSMAN_WILDCARD,
  isCrmUserRole,
  isMasterSlsmanWildcard,
  normalizeSalesmanKey,
  resolveCrmBookScope,
  textKey,
  uniqueSalesmanKeys,
  type CrmUserRole,
} from "./crmRoles";

export const CRM_SALESMAN_ADMIN_HREF = "/master-settings/crm-salesman";

export const CRM_SALESMAN_WRITE_ERROR =
  "TODO(backend): GRANT INSERT, UPDATE, DELETE ON public.crm_user_salesman to the app role (table is LIVE — do not CREATE).";

export type CrmSalesmanMapping = {
  userId: string;
  slsman: string;
  role: CrmUserRole;
};

export type InformSlsmanOpt = {
  slsman: string;
  name: string;
};

export type PlannedMappingRow = {
  slsman: string;
  role: CrmUserRole;
};

export type PlanMappingsResult =
  | { ok: true; rows: PlannedMappingRow[] }
  | { ok: false; error: string };

export type SeedPlanResult = {
  seeded: boolean;
  rows: Array<{ userId: string; slsman: string; role: CrmUserRole }>;
};

export function parseRequiredCrmUserRole(value: unknown): CrmUserRole | null {
  const role = normalizeSalesmanKey(value);
  if (isCrmUserRole(role)) return role;
  return null;
}

export function salesmanInList(value: unknown, keys: string[]): boolean {
  const needle = normalizeSalesmanKey(value);
  if (!needle) return false;
  for (let i = 0; i < keys.length; i++) {
    if (normalizeSalesmanKey(keys[i]) === needle) return true;
  }
  return false;
}

export function filterAssignableInformCodes(values: unknown, available: string[]): string[] {
  const raw = uniqueSalesmanKeys(values);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const code = raw[i];
    if (isMasterSlsmanWildcard(code)) continue;
    if (!salesmanInList(code, available)) continue;
    out.push(code);
  }
  return out;
}

export function firstAssignableInformCode(available: string[]): string {
  for (let i = 0; i < available.length; i++) {
    const code = textKey(available[i]);
    if (code && !isMasterSlsmanWildcard(code)) return code;
  }
  return "";
}

/** Master/manager/salesperson rows to persist. Never invents Inform codes. */
export function planUserMappings(opts: {
  role: unknown;
  slsmanCodes?: unknown;
  availableSlsman: string[];
}): PlanMappingsResult {
  const role = parseRequiredCrmUserRole(opts.role);
  if (!role) {
    return { ok: false, error: "role must be salesperson, manager, or master" };
  }
  if (role === "master") {
    return { ok: true, rows: [{ slsman: MASTER_SLSMAN_WILDCARD, role: "master" }] };
  }
  const available = uniqueSalesmanKeys(opts.availableSlsman);
  if (role === "manager") {
    const picked = filterAssignableInformCodes(opts.slsmanCodes, available);
    const slsman = picked[0] || firstAssignableInformCode(available);
    if (!slsman) {
      return {
        ok: false,
        error: "Manager sees the full tenant, but no salesperson codes were found for this company.",
      };
    }
    return { ok: true, rows: [{ slsman: slsman, role: "manager" }] };
  }
  const codes = filterAssignableInformCodes(opts.slsmanCodes, available);
  if (!codes.length) {
    return {
      ok: false,
      error: "Salesperson needs at least one salesperson code from this company's books. Do not invent codes.",
    };
  }
  const rows: PlannedMappingRow[] = [];
  for (let i = 0; i < codes.length; i++) {
    rows.push({ slsman: codes[i], role: "salesperson" });
  }
  return { ok: true, rows: rows };
}

/** If the tenant book table is empty, seed is_master users with slsman='*' only. */
export function planEmptyTenantSeed(opts: {
  existingCount: number;
  users: Array<{ id: string; isMaster?: boolean }>;
}): SeedPlanResult {
  if (opts.existingCount > 0) {
    return { seeded: false, rows: [] };
  }
  const rows: SeedPlanResult["rows"] = [];
  const seen: Record<string, boolean> = {};
  const users = Array.isArray(opts.users) ? opts.users : [];
  for (let i = 0; i < users.length; i++) {
    const user = users[i];
    const id = textKey(user.id);
    if (!id || !user.isMaster || seen[id]) continue;
    seen[id] = true;
    rows.push({ userId: id, slsman: MASTER_SLSMAN_WILDCARD, role: "master" });
  }
  return { seeded: rows.length > 0, rows: rows };
}

export function mergeAvailableSlsman(nteCodes: string[], assignedCodes: string[]): string[] {
  return uniqueSalesmanKeys(
    nteCodes.concat(assignedCodes).filter(function (code) {
      return !isMasterSlsmanWildcard(code);
    })
  );
}

export function userVisibleOnTenant(
  user: { isMaster?: boolean; memberships?: Array<{ tenantId?: string }> },
  tenantId: string
): boolean {
  if (user.isMaster) return true;
  const tid = textKey(tenantId);
  const mems = user.memberships || [];
  for (let i = 0; i < mems.length; i++) {
    if (textKey(mems[i].tenantId) === tid) return true;
  }
  return false;
}

function mappingRoleLabel(role: CrmUserRole) {
  if (role === "master") return "Master";
  if (role === "manager") return "Manager";
  return "Salesperson";
}

export function describeMappingBook(rows: Array<{ slsman?: unknown; role?: unknown }>) {
  const scope = resolveCrmBookScope({ rows: rows });
  if (scope.role === "master" || scope.role === "manager") {
    return mappingRoleLabel(scope.role) + " · full tenant";
  }
  const codes = scope.salesmanKeys || [];
  if (!codes.length) return "Salesperson · no Inform codes";
  return "Salesperson · " + codes.join(", ");
}

export function collectDistinctSlsman(rows: unknown): InformSlsmanOpt[] {
  const out: InformSlsmanOpt[] = [];
  const seen: Record<string, boolean> = {};
  if (!Array.isArray(rows)) return out;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    const slsman = textKey(row.slsman);
    const norm = normalizeSalesmanKey(slsman);
    if (!norm || isMasterSlsmanWildcard(slsman) || seen[norm]) continue;
    seen[norm] = true;
    out.push({ slsman: slsman, name: textKey(row.name) });
  }
  return out;
}

export function crmSalesmanWriteError(e?: unknown) {
  const msg = e && typeof e === "object" && "message" in e ? String((e as { message?: string }).message) : "";
  const lower = msg.toLowerCase();
  if (
    msg.indexOf("TODO(backend)") === 0 ||
    !msg ||
    lower.indexOf("permission denied") >= 0 ||
    lower.indexOf("does not exist") >= 0 ||
    lower.indexOf("undefined table") >= 0
  ) {
    return todoSetupMessage(msg, CRM_SALESMAN_WRITE_ERROR);
  }
  return msg;
}
