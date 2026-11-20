/**
 * Ask Mike Admin tenant master — serialize + patch planning.
 * Writes go through tenantStore (same public.tenants model as Master Settings).
 * Routes come from Coder 1's askMikeAdmin href helpers. Do not own the shell.
 */

import { askMikeAdminApiHref, askMikeAdminHref } from "./askMikeAdmin";
import {
  DEFAULT_TENANT_PRODUCT_FLAGS,
  PRODUCT_ACCESS_IDS,
  PRODUCT_ACCESS_LABELS,
  parseProductFlags,
  type TenantProductFlags,
} from "./productAccess";
import { parseUpdateTenantInput } from "./tenantMaster";

export const ADMIN_TENANTS_LIST_PATH = askMikeAdminHref("tenants");
export const ADMIN_TENANTS_API_PATH = askMikeAdminApiHref("tenants");

export type AdminTenantRow = {
  id: string;
  name: string;
  slug: string | null;
  companyTag: string;
  active: boolean;
  displayLabel: string;
  products: TenantProductFlags;
  tagEditable?: boolean;
  tagLockedReason?: string | null;
};

export type AdminTenantPatch = {
  name?: string;
  slug?: string;
  companyTag?: string;
  active?: boolean;
  products?: TenantProductFlags;
};

export function adminTenantHref(tenantId: string): string {
  return ADMIN_TENANTS_LIST_PATH + "/" + encodeURIComponent(String(tenantId || "").trim());
}

export function adminTenantApiPath(tenantId?: string): string {
  const id = String(tenantId || "").trim();
  return id ? ADMIN_TENANTS_API_PATH + "/" + encodeURIComponent(id) : ADMIN_TENANTS_API_PATH;
}

export function serializeAdminTenant(
  t: {
    id: string;
    name: string;
    slug: string | null;
    company_tag: string;
    active: boolean;
    displayLabel: string;
    tagEditable?: boolean;
    tagLockedReason?: string | null;
  },
  products?: TenantProductFlags | null
): AdminTenantRow {
  const row: AdminTenantRow = {
    id: t.id,
    name: t.name,
    slug: t.slug,
    companyTag: t.company_tag,
    active: t.active,
    displayLabel: t.displayLabel,
    products: products ? { ...products } : { ...DEFAULT_TENANT_PRODUCT_FLAGS },
  };
  if (t.tagEditable != null) row.tagEditable = t.tagEditable;
  if (t.tagLockedReason != null) row.tagLockedReason = t.tagLockedReason;
  return row;
}

export function hasProductBody(body: Record<string, unknown>) {
  return (
    body.products != null ||
    body.allowedProducts != null ||
    body.bi != null ||
    body.crm != null ||
    body.collections != null
  );
}

export function parseAdminTenantPatch(body: Record<string, unknown>): AdminTenantPatch {
  const patch: AdminTenantPatch = {};
  if (body.name != null || body.slug != null || body.companyTag != null) {
    const parsed = parseUpdateTenantInput({
      name: body.name,
      slug: body.slug,
      companyTag: body.companyTag,
    });
    if (parsed.name) patch.name = parsed.name;
    if (parsed.slug) patch.slug = String(body.slug).trim();
    if (parsed.companyTag) patch.companyTag = parsed.companyTag;
  }
  if (typeof body.active === "boolean") {
    patch.active = body.active;
  }
  if (hasProductBody(body)) {
    patch.products = parseProductFlags(body);
  }
  if (
    patch.name == null &&
    patch.slug == null &&
    patch.companyTag == null &&
    patch.active == null &&
    !patch.products
  ) {
    throw new Error("name, slug, companyTag, active, or products is required");
  }
  return patch;
}

export function productAccessSummary(products: TenantProductFlags | null | undefined): string {
  const flags = products || DEFAULT_TENANT_PRODUCT_FLAGS;
  const labels: string[] = [];
  for (let i = 0; i < PRODUCT_ACCESS_IDS.length; i++) {
    const id = PRODUCT_ACCESS_IDS[i];
    if (flags[id]) labels.push(PRODUCT_ACCESS_LABELS[id]);
  }
  return labels.length ? labels.join(" · ") : "None";
}
