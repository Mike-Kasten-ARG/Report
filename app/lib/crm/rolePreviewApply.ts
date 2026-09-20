/**
 * Server-only: apply Master preview + owner-chip narrowing using the live store.
 * Does not rewrite crmRoles / crmAcl.
 */

import { cookies } from "next/headers";
import type { CrmBookScope } from "../auth/crmAcl";
import { nteCompanyTagForBook } from "../auth/crmRoles";
import { loadSoCustomerNums } from "../auth/crmRolesStore";
import {
  CRM_CANONICAL_OWNERS,
  CRM_UNASSIGNED_OWNER,
  parseOwnerFilterParam,
} from "./ownerFilters";
import {
  applyCrmPreviewToScope,
  canSwitchCrmRole,
  CRM_PREVIEW_OWNERS_COOKIE,
  CRM_PREVIEW_ROLE_COOKIE,
  parseCrmPreviewOwners,
  parseCrmPreviewRole,
} from "./rolePreview";

function readPreviewCookies(): { role: string; owners: string } {
  try {
    const store = cookies();
    return {
      role: String((store.get(CRM_PREVIEW_ROLE_COOKIE) && store.get(CRM_PREVIEW_ROLE_COOKIE)!.value) || ""),
      owners: String((store.get(CRM_PREVIEW_OWNERS_COOKIE) && store.get(CRM_PREVIEW_OWNERS_COOKIE)!.value) || ""),
    };
  } catch {
    return { role: "", owners: "" };
  }
}

export async function applyStoredCrmPreview(opts: {
  live: CrmBookScope;
  isMaster?: boolean;
  tenantId?: string | null;
  companyTag?: string | null;
}): Promise<{ scope: CrmBookScope; preview: boolean }> {
  const raw = readPreviewCookies();
  const applied = applyCrmPreviewToScope({
    live: opts.live,
    canSwitch: canSwitchCrmRole({ isMaster: opts.isMaster, role: opts.live.role }),
    previewRole: parseCrmPreviewRole(raw.role),
    previewOwners: parseCrmPreviewOwners(raw.owners),
  });
  if (!applied.preview) return { scope: opts.live, preview: false };
  if (!applied.needsCustomerNums) return { scope: applied.scope, preview: true };
  const keys = applied.scope.salesmanKeys || [];
  const companyTag = nteCompanyTagForBook({ companyTag: opts.companyTag, tenantId: opts.tenantId });
  const customerNums = await loadSoCustomerNums({
    salesmanKeys: keys,
    companyTag: companyTag,
  });
  return {
    scope: {
      role: applied.scope.role,
      salesmanKeys: keys,
      customerNums: customerNums,
    },
    preview: true,
  };
}

/** Narrow an already-resolved book to one owner chip (H / Ct / Sb). Unassigned stays in-memory. */
export async function scopeForOwnerFilter(
  scope: CrmBookScope,
  owner: string | null | undefined,
  opts?: { tenantId?: string | null; companyTag?: string | null }
): Promise<{ scope: CrmBookScope; assignedNums: string[] | null }> {
  const filter = parseOwnerFilterParam(owner);
  if (!filter || filter === CRM_UNASSIGNED_OWNER) {
    if (filter === CRM_UNASSIGNED_OWNER) {
      const companyTag = nteCompanyTagForBook({
        companyTag: opts && opts.companyTag,
        tenantId: opts && opts.tenantId,
      });
      const assignedNums = await loadSoCustomerNums({
        salesmanKeys: CRM_CANONICAL_OWNERS.slice(),
        companyTag: companyTag,
      });
      return { scope: scope, assignedNums: assignedNums };
    }
    return { scope: scope, assignedNums: null };
  }
  const companyTag = nteCompanyTagForBook({
    companyTag: opts && opts.companyTag,
    tenantId: opts && opts.tenantId,
  });
  const nums = await loadSoCustomerNums({
    salesmanKeys: [filter],
    companyTag: companyTag,
  });
  if (scope.customerNums == null) {
    return {
      scope: { role: scope.role, salesmanKeys: [filter], customerNums: nums },
      assignedNums: nums,
    };
  }
  const live = scope.customerNums;
  const intersected: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < nums.length; i++) {
    const num = nums[i];
    const key = String(num || "").trim().toLowerCase();
    if (!key || seen[key]) continue;
    let hit = false;
    for (let j = 0; j < live.length; j++) {
      if (String(live[j] || "").trim().toLowerCase() === key) {
        hit = true;
        break;
      }
    }
    if (!hit) continue;
    seen[key] = true;
    intersected.push(num);
  }
  return {
    scope: { role: scope.role, salesmanKeys: [filter], customerNums: intersected },
    assignedNums: nums,
  };
}
