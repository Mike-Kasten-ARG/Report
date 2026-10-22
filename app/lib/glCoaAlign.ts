/**
 * Chart-of-accounts exact-match check for a TenantScope.
 *
 * There is no COA table: identity comes from public.nte_glb FY rows.
 * Type = the account's `group` code. Every income-statement account is also
 * loaded with group 'IS'; those IS-group rows are excluded from the match.
 *
 * Mismatch if an account is missing from any tenant in the set, or if the
 * normalized (lower / trim / collapse spaces) name or group differs.
 * Cached by scope.cacheKey + FY. Single-tenant is always aligned.
 */

import { getSql } from "./db";
import {
  GL_ALIGN_BANNER,
  fiscalYearTokens,
  glAlignPayload,
  requireGlTenantTags,
  type GlLoadScope,
} from "./glScope";
import { runtimeCacheGetOrLoad, runtimeCacheKey } from "./runtimeCache";
import type { TenantScope } from "./tenant-scope";

export { GL_ALIGN_BANNER };

export type CoaAccountRow = {
  tenantTag: string;
  glNum: string;
  glDesc: string;
  groupCode: string;
};

export type CoaAlignment = {
  aligned: boolean;
  flagged: number;
  glsAlign: boolean;
  glAlignBanner: string | null;
  fiscalYear: string;
};

const COA_CACHE_TTL_MS = 3 * 60 * 1000;

export function normalizeCoaText(value: unknown): string {
  return String(value == null ? "" : value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function isIsGroupCode(value: unknown): boolean {
  return normalizeCoaText(value) === "is";
}

export function evaluateCoaAlignment(accounts: CoaAccountRow[], tenantTags: string[]): {
  aligned: boolean;
  flagged: number;
} {
  const tags = (tenantTags || []).map(function (tag) {
    return String(tag || "").trim();
  }).filter(Boolean);
  if (tags.length <= 1) return { aligned: true, flagged: 0 };

  const byGl: Record<string, Record<string, { name: string; group: string }>> = {};
  for (let i = 0; i < accounts.length; i++) {
    const row = accounts[i];
    if (isIsGroupCode(row.groupCode)) continue;
    const gl = String(row.glNum || "").trim();
    const tag = String(row.tenantTag || "").trim();
    if (!gl || !tag) continue;
    if (!byGl[gl]) byGl[gl] = {};
    if (byGl[gl][tag]) continue;
    byGl[gl][tag] = {
      name: normalizeCoaText(row.glDesc),
      group: normalizeCoaText(row.groupCode),
    };
  }

  const gls = Object.keys(byGl);
  let flagged = 0;
  for (let i = 0; i < gls.length; i++) {
    const per = byGl[gls[i]];
    let mismatch = false;
    let sample: { name: string; group: string } | null = null;
    for (let t = 0; t < tags.length; t++) {
      const hit = per[tags[t]];
      if (!hit) {
        mismatch = true;
        break;
      }
      if (!sample) {
        sample = hit;
        continue;
      }
      if (hit.name !== sample.name || hit.group !== sample.group) {
        mismatch = true;
        break;
      }
    }
    if (mismatch) flagged += 1;
  }
  return { aligned: flagged === 0, flagged: flagged };
}

export function fiscalYearCacheToken(year: number | null | undefined): string {
  const tokens = fiscalYearTokens(year);
  return tokens.length ? tokens[tokens.length - 1] : "all";
}

export async function loadCoaAccounts(scope: GlLoadScope | TenantScope, year: number | null): Promise<CoaAccountRow[]> {
  const tags = requireGlTenantTags(scope);
  const sql = getSql();
  const tokens = fiscalYearTokens(year);
  const rows = tokens.length
    ? await sql`
        SELECT DISTINCT ON (TRIM(b.tenant_id::text), TRIM(b.gl_num))
          TRIM(b.tenant_id::text) as tenant_id,
          NULLIF(TRIM(b.gl_num), '') as gl_num,
          COALESCE(NULLIF(TRIM(b."desc"), ''), '') as gl_desc,
          COALESCE(NULLIF(TRIM(b."group"), ''), '') as group_code
        FROM public.nte_glb b
        WHERE TRIM(b.tenant_id::text) = ANY(${tags}::text[])
          AND UPPER(TRIM(b."group")) <> 'IS'
          AND TRIM(b.fiscal_year) = ANY(${tokens}::text[])
        ORDER BY TRIM(b.tenant_id::text), TRIM(b.gl_num)
        LIMIT 20000
      `
    : await sql`
        SELECT DISTINCT ON (TRIM(b.tenant_id::text), TRIM(b.gl_num))
          TRIM(b.tenant_id::text) as tenant_id,
          NULLIF(TRIM(b.gl_num), '') as gl_num,
          COALESCE(NULLIF(TRIM(b."desc"), ''), '') as gl_desc,
          COALESCE(NULLIF(TRIM(b."group"), ''), '') as group_code
        FROM public.nte_glb b
        WHERE TRIM(b.tenant_id::text) = ANY(${tags}::text[])
          AND UPPER(TRIM(b."group")) <> 'IS'
        ORDER BY TRIM(b.tenant_id::text), TRIM(b.gl_num)
        LIMIT 20000
      `;
  const out: CoaAccountRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    const glNum = String(row.gl_num || "").trim();
    const tag = String(row.tenant_id || "").trim();
    if (!glNum || !tag) continue;
    out.push({
      tenantTag: tag,
      glNum: glNum,
      glDesc: String(row.gl_desc || ""),
      groupCode: String(row.group_code || ""),
    });
  }
  return out;
}

let loadCoaAlignmentForTests: ((scope: TenantScope | GlLoadScope, year: number | null) => Promise<CoaAlignment>) | null =
  null;

export function setLoadCoaAlignmentForTests(
  reader: ((scope: TenantScope | GlLoadScope, year: number | null) => Promise<CoaAlignment>) | null
) {
  loadCoaAlignmentForTests = reader;
}

export async function loadCoaAlignment(
  scope: TenantScope | GlLoadScope,
  year: number | null
): Promise<CoaAlignment> {
  if (loadCoaAlignmentForTests) return loadCoaAlignmentForTests(scope, year);
  const tags = requireGlTenantTags(scope);
  const fy = fiscalYearCacheToken(year);
  const cacheKey = "cacheKey" in scope ? scope.cacheKey : "";
  const key = runtimeCacheKey(["gl-coa-align", cacheKey, fy]);
  return runtimeCacheGetOrLoad(
    key,
    async function () {
      if (tags.length <= 1) {
        return {
          aligned: true,
          flagged: 0,
          fiscalYear: fy,
          ...glAlignPayload(true),
        };
      }
      const accounts = await loadCoaAccounts(scope as GlLoadScope, year);
      const result = evaluateCoaAlignment(accounts, tags);
      return {
        aligned: result.aligned,
        flagged: result.flagged,
        fiscalYear: fy,
        ...glAlignPayload(result.aligned),
      };
    },
    COA_CACHE_TTL_MS
  );
}
