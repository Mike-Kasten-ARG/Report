import { todoSetupMessage } from "./setupHttpCopy";
import { getSql } from "../db";
import { loadAssignedCustomerNums } from "../crm/assignmentStore";
import { mergeBookCustomerNums } from "../crm/assignment";
import {
  nteCompanyTagForBook,
  parseCrmUserRole,
  resolveCrmBookScope,
  salesmanKeysSqlList,
  textKey,
  type CrmBookScope,
  type CrmUserSalesmanRow,
} from "./crmRoles";

export const CRM_ROLES_SETUP_ERROR =
  "TODO(backend): GRANT SELECT ON public.crm_user_salesman to the app role (table is LIVE — do not CREATE).";

export const CRM_ROLES_SETUP_PUBLIC =
  "CRM roles setup is incomplete. Ask the database owner to grant the app role.";

type ProbeState = "unknown" | "ok" | "missing";

let probeState: ProbeState = "unknown";

function isPermissionError(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: unknown) {
  const msg = String(e && typeof e === "object" && "message" in e ? (e as { message?: string }).message : e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function crmRolesSetupError(e?: unknown) {
  const msg = e && typeof e === "object" && "message" in e ? String((e as { message?: string }).message) : "";
  return todoSetupMessage(msg, CRM_ROLES_SETUP_ERROR);
}

/** Probe-first only. Table already exists — never CREATE. */
export async function probeCrmUserSalesman(): Promise<boolean> {
  if (probeState === "ok") return true;
  if (probeState === "missing") return false;
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.crm_user_salesman LIMIT 0`;
    probeState = "ok";
    return true;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      probeState = "missing";
      return false;
    }
    throw e;
  }
}

export async function loadCrmUserSalesmanRows(userId: string, tenantId: string): Promise<CrmUserSalesmanRow[]> {
  const uid = textKey(userId);
  const tid = textKey(tenantId);
  if (!uid || !tid) return [];
  const ok = await probeCrmUserSalesman();
  if (!ok) return [];
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT slsman, role
      FROM public.crm_user_salesman
      WHERE user_id = ${uid}::uuid AND tenant_id = ${tid}::uuid
    `;
    const out: CrmUserSalesmanRow[] = [];
    if (!Array.isArray(rows)) return out;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as Record<string, unknown>;
      out.push({
        slsman: textKey(row.slsman),
        role: parseCrmUserRole(row.role),
      });
    }
    return out;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      probeState = "missing";
      return [];
    }
    throw e;
  }
}

export async function loadSoCustomerNums(opts: {
  salesmanKeys: string[];
  companyTag?: string | null;
}): Promise<string[]> {
  const list = salesmanKeysSqlList(opts.salesmanKeys);
  if (list == null || !opts.salesmanKeys.length) return [];
  const companyTag = textKey(opts.companyTag).toLowerCase() || null;
  if (!companyTag) return [];
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT DISTINCT NULLIF(TRIM(h.cust_num), '') as cust_num
      FROM public.nte_so_h h
      WHERE NULLIF(TRIM(h.cust_num), '') IS NOT NULL
        AND LOWER(TRIM(h.slsman)) IN (
          SELECT LOWER(TRIM(x))
          FROM unnest(string_to_array(${list}::text, chr(31))) AS x
          WHERE NULLIF(TRIM(x), '') IS NOT NULL
        )
        AND LOWER(TRIM(h.tenant_id::text)) = ${companyTag}
    `;
    const out: string[] = [];
    const seen: Record<string, boolean> = {};
    if (!Array.isArray(rows)) return out;
    for (let i = 0; i < rows.length; i++) {
      const num = textKey((rows[i] as Record<string, unknown>).cust_num);
      const norm = num.toLowerCase();
      if (!norm || seen[norm]) continue;
      seen[norm] = true;
      out.push(num);
    }
    return out;
  } catch (e: unknown) {
    if (isMissingRelation(e) || isPermissionError(e)) return [];
    throw e;
  }
}

export async function resolveStoredCrmBookScope(opts: {
  isMaster?: boolean;
  forceDemo?: boolean;
  userId: string;
  tenantId: string;
  companyTag?: string | null;
  username?: string | null;
}): Promise<CrmBookScope> {
  if (opts.isMaster) {
    return { role: "master", salesmanKeys: null, customerNums: null };
  }
  if (opts.forceDemo) {
    return { role: "manager", salesmanKeys: null, customerNums: null };
  }
  const rows = await loadCrmUserSalesmanRows(opts.userId, opts.tenantId);
  const resolved = resolveCrmBookScope({ isMaster: false, rows: rows });
  if (resolved.salesmanKeys == null) {
    return {
      role: resolved.role,
      salesmanKeys: null,
      customerNums: null,
    };
  }
  const companyTag = nteCompanyTagForBook({ companyTag: opts.companyTag, tenantId: opts.tenantId });
  const soNums = await loadSoCustomerNums({
    salesmanKeys: resolved.salesmanKeys,
    companyTag: companyTag,
  });
  const assignedNums = await loadAssignedCustomerNums({
    salesmanKeys: resolved.salesmanKeys,
    tenantId: opts.tenantId,
    companyTag: companyTag,
  });
  return {
    role: resolved.role,
    salesmanKeys: resolved.salesmanKeys,
    customerNums: mergeBookCustomerNums(soNums, assignedNums),
  };
}
