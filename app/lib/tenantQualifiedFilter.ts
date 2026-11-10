/**
 * Client-safe tag:code / tag|code filter helpers. No Next/server imports.
 * Combined catalogs use the #400 salesman pair convention (`tag:code`).
 */

import { combinedChartLabel } from "./combinedChartLabel";

export function splitTenantQualifiedFilter(
  raw: string | null | undefined
): { value: string | null; tenant: string } {
  const text = String(raw == null ? "" : raw).trim();
  if (!text || text.toLowerCase() === "all") return { value: null, tenant: "" };
  const colon = text.indexOf(":");
  if (colon > 0 && colon < text.length - 1) {
    const tag = text.slice(0, colon).trim();
    const code = text.slice(colon + 1).trim();
    if (tag && code) return { value: code, tenant: tag };
  }
  const pipe = text.indexOf("|");
  if (pipe > 0 && pipe < text.length - 1) {
    const tag = text.slice(0, pipe).trim();
    const code = text.slice(pipe + 1).trim();
    if (tag && code) return { value: code, tenant: tag };
  }
  return { value: text, tenant: "" };
}

export function taggedFilterCaption(
  kind: string,
  value: string | null | undefined,
  tenant: string
): string | null {
  const text = String(value == null ? "" : value).trim();
  if (!text) return null;
  return kind + ": " + combinedChartLabel({ tenant: tenant }, text);
}

const IMPLIED_KEYS = ["writer", "customer", "warehouse", "branch", "shpvia", "shipVia", "salesman", "product"];

export function impliedTenantFromFilters(q: Record<string, unknown>): string | null {
  const tags: string[] = [];
  for (let i = 0; i < IMPLIED_KEYS.length; i++) {
    const raw = q[IMPLIED_KEYS[i]];
    if (raw == null) continue;
    const tag = splitTenantQualifiedFilter(String(raw)).tenant.toLowerCase();
    if (!tag) continue;
    if (tags.indexOf(tag) < 0) tags.push(tag);
  }
  return tags.length === 1 ? tags[0] : null;
}

/** When a filter already names one tenant (`bf:DG`), stamp tenant= so the drill stays tenant-correct. */
export function stampImpliedFilterTenant<T extends { tenant?: unknown; tenantTag?: unknown }>(q: T): T {
  const existing = String(q.tenant || q.tenantTag || "").trim();
  if (existing && existing.toLowerCase() !== "all") return q;
  const tag = impliedTenantFromFilters(q as Record<string, unknown>);
  if (!tag) return q;
  return Object.assign({}, q, { tenant: tag });
}
