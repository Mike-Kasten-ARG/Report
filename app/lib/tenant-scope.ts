/**
 * UC8 multi-tenant TenantScope (S1).
 *
 * Converted routes call resolveTenantScope / requireApiTenantScope.
 * Legacy single-tenant helpers (getSessionTenant / requireApiTenant) fail-closed
 * when the selected scope is combined — they must never silently return one
 * tenant's or all tenants' data.
 *
 * salesmanByTenant[tag] === null → no restriction
 * salesmanByTenant[tag] === []   → no rows
 * salesmanByTenant[tag] === [..] → only those Inform codes
 *
 * SQL helpers THROW on an empty tenant set (never NULL-escape to all tenants).
 */

import { NextResponse } from "next/server";
import {
  INTERNAL_BRIEF_COMPANY_TAG_HEADER,
  TenantAuthError,
  applyInternalBriefActorOrDeny,
  isInternalBriefRequest,
  readInternalBriefActor,
  salesmanByTenantCodesFromScope,
  type InternalBriefActor,
  type SessionTenant,
} from "./auth/sessionTenant";
import {
  SalesmanScopeUnavailableError,
  ensureUserSalesmanScopeSchema,
  loadUserSalesmanScopes,
  type UserSalesmanScopeRow,
} from "./auth/userSalesmanScope";
import { getSql } from "./db";
import { DEMO_COOKIE, parseDemoFlag } from "./demo/persist";
import { isForcedDemoUser } from "./demo/forceFlag";
import { gatedProductIdForPath } from "./products";
import {
  defaultProductIds,
  isProductAccessId,
  PRODUCT_ACCESS_LABELS,
  productIdsForTenantClaim,
  sessionAllowsDemoProducts,
  sessionAllowsMaster,
  type ProductAccessId,
} from "./auth/productAccess";
import { loadAllowedProductIds, setLoadAllowedProductIdsForTests } from "./auth/productAccessStore";
import {
  UNRESTRICTED_SALESMAN_SCOPE,
  codeInList,
  parseSalesmanPairParam,
  parseSalesmanPairToken,
  uniqueSlsmanCodes,
  type SalesmanScope,
} from "./auth/salesmanFilter";
import { bindRequestSalesmanScope } from "./auth/salesmanRequestScope";
import { peekBoundTenantScopeForRequest } from "./auth/tenantRequestScope";
import { assertLiveSessionUser, isLiveSessionUserTestHook } from "./auth/liveSessionUser";
import { boundTtlCache, liveSessionTtlMs } from "./auth/liveSessionUserState";
import {
  ALL_TENANTS_SELECTION,
  compareTenantTagThenId,
  EMPTY_TENANT_SCOPE,
  INVALID_SALESMAN,
  isPickOneTenantError,
  PICK_ONE_TENANT,
  PICK_ONE_TENANT_STATUS,
  pickOneTenantResponseBody,
  SALESMAN_NOT_IN_SCOPE,
  TENANT_NOT_IN_MEMBERSHIPS,
  TENANT_QUERY_PARAM,
  TENANT_REQUEST_PARAM_KEYS,
} from "./tenantScopeConstants";

export {
  ALL_TENANTS_SELECTION,
  compareTenantTagThenId,
  EMPTY_TENANT_SCOPE,
  INVALID_SALESMAN,
  PICK_ONE_TENANT,
  PICK_ONE_TENANT_STATUS,
  SALESMAN_NOT_IN_SCOPE,
  TENANT_NOT_IN_MEMBERSHIPS,
  TENANT_QUERY_PARAM,
  TENANT_REQUEST_PARAM_KEYS,
} from "./tenantScopeConstants";

export type TenantRef = { id: string /*tenants.id uuid*/; tag: string /*company_tag = nte tenant_id*/; name: string };

export type TenantScope = {
  mode: "combined" | "single";
  tenants: TenantRef[]; // sorted by tag; length>=1
  tenantIds: string[]; // uuids, same order (app tables)
  tenantTags: string[]; // company tags, same order (NTE_* tables)
  salesmanByTenant: Record<string /*tag*/, string[] | null>; // null = unrestricted; [] = no rows; [..] = only these codes
  demo: boolean; // forceDemo || demo-mode: apply alias overlay
  cacheKey: string; // 'tenants=' + tenantTags.join(',') + '|s=' + hash(salesmanByTenant) + '|d=' + demo
  primary: TenantRef; // the single tenant, or tenants[0]; for single-tenant-only pages
};

export type TenantScopeSession = {
  userId: string;
  username?: string;
  isMaster?: boolean;
  forceDemo?: boolean;
  demoMode?: boolean;
  tenantId: string;
  tenantCompanyTag: string;
  tenantName?: string;
  allowedTenantIds?: string[];
  tenantSelection?: string | null;
  userType?: string;
  slsmanCodes?: string[];
  /** Internal owner briefs: empty memberships 403 ("Forbidden") instead of EMPTY_TENANT_SCOPE. */
  forbidJwtTenantFallback?: boolean;
};

export type SalesmanCatalogRow = {
  slsman: string;
  name?: string;
  tenantTag?: string;
};

export type ProductExclusion = {
  id: string;
  tag: string;
  name: string;
  productId: string;
  productLabel: string;
};

export type ProductExclusionPayload = {
  name: string;
  tag: string;
  productId: string;
  productLabel: string;
  note: string;
};

export type NarrowedProductScope = {
  scope: TenantScope;
  excluded: ProductExclusion[];
};

type MembershipLoader = (userId: string) => Promise<TenantRef[]>;
type SalesmanScopeLoader = (userId: string) => Promise<UserSalesmanScopeRow[]>;
type ScopeReadableProbe = () => Promise<boolean>;
type ProductAccessLoader = (tenantId: string) => Promise<string[]>;
type SalesmanCatalogLoader = (scope: TenantScope) => Promise<SalesmanCatalogRow[]>;

function asProductAccessIdLoader(
  loader: ProductAccessLoader
): (tenantId: string) => Promise<ProductAccessId[]> {
  return async function (tenantId: string) {
    const ids = await loader(tenantId);
    const out: ProductAccessId[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (isProductAccessId(id)) out.push(id);
    }
    return out;
  };
}

let membershipLoaderForTests: MembershipLoader | null = null;
let salesmanLoaderForTests: SalesmanScopeLoader | null = null;
let scopeReadableForTests: ScopeReadableProbe | null = null;
let productAccessLoaderForTests: ProductAccessLoader | null = null;
let salesmanCatalogLoaderForTests: SalesmanCatalogLoader | null = null;

const membershipTtlCache = new Map<string, { at: number; tenants: TenantRef[] }>();
const membershipInflight = new Map<string, Promise<TenantRef[]>>();

export function clearLiveMembershipCacheForTests() {
  membershipTtlCache.clear();
  membershipInflight.clear();
}

export function liveMembershipTtlCacheSizeForTests() {
  return membershipTtlCache.size;
}

export function seedLiveMembershipTtlCacheForTests(count: number) {
  for (let i = 0; i < count; i++) {
    rememberLiveMemberships("seed-" + String(i), []);
  }
}

function rememberLiveMemberships(userId: string, tenants: TenantRef[]) {
  const now = Date.now();
  boundTtlCache(membershipTtlCache, now, liveSessionTtlMs());
  membershipTtlCache.set(userId, { at: now, tenants: tenants });
}

export function hasTenantScopeMembershipLoaderForTests() {
  return !!membershipLoaderForTests;
}

/** Test hook: inject membership + salesman-scope readers (never hits prod). */
export function setTenantScopeReadersForTests(
  readers: {
    memberships?: MembershipLoader | null;
    salesmanScopes?: SalesmanScopeLoader | null;
    scopeReadable?: ScopeReadableProbe | null;
    productAccess?: ProductAccessLoader | null;
    salesmanCatalog?: SalesmanCatalogLoader | null;
  } | null
) {
  clearLiveMembershipCacheForTests();
  membershipLoaderForTests = readers && readers.memberships ? readers.memberships : null;
  salesmanLoaderForTests = readers && readers.salesmanScopes ? readers.salesmanScopes : null;
  scopeReadableForTests = readers && readers.scopeReadable ? readers.scopeReadable : null;
  salesmanCatalogLoaderForTests = readers && readers.salesmanCatalog ? readers.salesmanCatalog : null;
  if (!readers) {
    productAccessLoaderForTests = null;
    setLoadAllowedProductIdsForTests(null);
  } else if (readers.productAccess) {
    productAccessLoaderForTests = readers.productAccess;
    setLoadAllowedProductIdsForTests(asProductAccessIdLoader(readers.productAccess));
  } else {
    productAccessLoaderForTests = async function () {
      return defaultProductIds();
    };
    setLoadAllowedProductIdsForTests(async function () {
      return defaultProductIds();
    });
  }
}

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function sortTenantRefs(tenants: TenantRef[]): TenantRef[] {
  const out = tenants.slice();
  out.sort(function (a, b) {
    return compareTenantTagThenId(a, b);
  });
  return out;
}

function salesmanCodesList(codes: unknown): string[] | null {
  if (codes === null || codes === undefined) return null;
  if (Array.isArray(codes)) return codes.slice();
  if (typeof codes === "string") {
    const raw = codes.trim();
    if (!raw) return [];
    if (raw.charAt(0) === "{" && raw.charAt(raw.length - 1) === "}") {
      return uniqueSlsmanCodes(
        raw
          .slice(1, -1)
          .split(",")
          .map(function (part) {
            return part.replace(/^"|"$/g, "").trim();
          })
      );
    }
    return uniqueSlsmanCodes(raw);
  }
  return uniqueSlsmanCodes(codes);
}

function salesmanToken(codes: string[] | null | undefined): string {
  const list = salesmanCodesList(codes);
  if (list === null) return "null";
  const sorted = list.slice().sort();
  return "[" + sorted.join(",") + "]";
}

/** FNV-1a 32-bit hex. Distinguishes null vs [] per tag. */
export function stableScopeHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function hashSalesmanByTenant(
  salesmanByTenant: Record<string, string[] | null>,
  tenantTags: string[]
): string {
  const parts: string[] = [];
  for (let i = 0; i < tenantTags.length; i++) {
    const tag = tenantTags[i];
    const codes = Object.prototype.hasOwnProperty.call(salesmanByTenant, tag) ? salesmanByTenant[tag] : null;
    parts.push(tag + "=" + salesmanToken(codes));
  }
  return stableScopeHash(parts.join(";"));
}

export function tenantScopeCacheKey(
  tenantTags: string[],
  salesmanByTenant: Record<string, string[] | null>,
  demo: boolean
): string {
  const tags = tenantTags.slice();
  return (
    "tenants=" +
    tags.join(",") +
    "|s=" +
    hashSalesmanByTenant(salesmanByTenant, tags) +
    "|d=" +
    (demo ? "1" : "0")
  );
}

export function pickOneTenantResponse(): NextResponse {
  return NextResponse.json(pickOneTenantResponseBody(), { status: PICK_ONE_TENANT_STATUS });
}

function tenantAuthErrorResponse(e: TenantAuthError): NextResponse {
  if (e.message === PICK_ONE_TENANT || isPickOneTenantError(e.message)) {
    return NextResponse.json(pickOneTenantResponseBody(), { status: e.status || PICK_ONE_TENANT_STATUS });
  }
  return NextResponse.json({ error: e.message }, { status: e.status });
}

export function requireSingleTenantScope(
  scope: TenantScope
): { ok: true } | { ok: false; response: NextResponse } {
  if (!scope || scope.mode === "combined" || !scope.tenants || scope.tenants.length !== 1) {
    return { ok: false, response: pickOneTenantResponse() };
  }
  return { ok: true };
}

/** Combined session writes must pick a tenant. URL ?tenant= is an explicit pick for this request. */
export function requireExplicitTenantForWrite(
  tenant: { tenantSelection?: string | null } | null | undefined,
  request?: Request | null
): { ok: true } | { ok: false; response: NextResponse } {
  const selection = String((tenant && tenant.tenantSelection) || "").trim().toLowerCase();
  if (selection !== ALL_TENANTS_SELECTION) return { ok: true };
  if (requestedTenantFromRequest(request)) return { ok: true };
  return { ok: false, response: pickOneTenantResponse() };
}

function throwEmptyScope(): never {
  throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
}

/** `TRIM(alias.tenant_id::text) = ANY(p::text[])`. Empty/undefined p throws — never all tenants. */
export function nteTenantInSql(alias: string, p: string): string {
  if (p == null || String(p).trim() === "") throwEmptyScope();
  return "TRIM(" + alias + ".tenant_id::text) = ANY(" + p + "::text[])";
}

/** `alias.tenant_id = ANY(p::uuid[])`. Empty/undefined p throws — never all tenants. */
export function uuidTenantInSql(alias: string, p: string): string {
  if (p == null || String(p).trim() === "") throwEmptyScope();
  return alias + ".tenant_id = ANY(" + p + "::uuid[])";
}

function pushParam(params: unknown[], value: unknown): string {
  params.push(value);
  return "$" + params.length;
}

/**
 * Tables that actually carry Inform salesman codes. Dimension / detail /
 * AP / inventory tables do not — never emit alias.slsman on those.
 * Open AR uses slsmn (different spelling). Never ALTER NTE_*.
 */
export const NTE_SALESMAN_COLUMN: Record<string, string> = {
  nte_invoice_h: "slsman",
  nte_so_h: "slsman",
  nte_quotes_h: "slsman",
  nte_accounting_open_ar: "slsmn",
  so_header: "slsman",
  quotes_header: "slsman",
  crm_account_assignments: "slsman",
};

export function nteSalesmanColumn(table: string): string | null {
  const key = str(table).replace(/^public\./i, "").toLowerCase();
  if (!key) return null;
  return Object.prototype.hasOwnProperty.call(NTE_SALESMAN_COLUMN, key) ? NTE_SALESMAN_COLUMN[key] : null;
}

/** Invoice line / dim aliases — no slsman column. Use nteTenantFrag, never salesmanPredicateSql. */
export const NTE_DETAIL_ALIASES: Record<string, true> = { d: true, ddim: true };

export function isNteDetailAlias(alias: string): boolean {
  return Object.prototype.hasOwnProperty.call(NTE_DETAIL_ALIASES, str(alias).toLowerCase());
}

export function assertSalesmanAliasNotDetail(alias: string): void {
  if (isNteDetailAlias(alias)) {
    throw new Error("Salesman predicate cannot use invoice-detail alias '" + alias + "'");
  }
}

/**
 * Single-tenant SalesmanScope from the selected tenant's DB row, never the JWT
 * active tenant. Combined stays unrestricted here: the pair lock lives on
 * nteScopeFrag / salesmanPredicateSql.
 */
export function salesmanScopeFromTenantScope(scope: TenantScope): SalesmanScope {
  if (!scope || scope.mode === "combined") return UNRESTRICTED_SALESMAN_SCOPE;
  const tag = scope.primary && scope.primary.tag;
  if (!tag || !Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, tag)) {
    return UNRESTRICTED_SALESMAN_SCOPE;
  }
  const codes = scope.salesmanByTenant[tag];
  if (codes == null) return UNRESTRICTED_SALESMAN_SCOPE;
  return {
    mode: "forced",
    userType: "salesman",
    assignedCodes: uniqueSlsmanCodes(codes),
  };
}

export function querySalesmanScope(scope: TenantScope, _jwtScope?: SalesmanScope | null): SalesmanScope {
  return salesmanScopeFromTenantScope(scope);
}

function findScopeTag(scope: TenantScope, tag: string): string | null {
  const wanted = str(tag).toLowerCase();
  if (!wanted) return null;
  for (let i = 0; i < scope.tenantTags.length; i++) {
    if (scope.tenantTags[i].toLowerCase() === wanted) return scope.tenantTags[i];
  }
  return null;
}

function allowedCodesForTag(scope: TenantScope, tag: string): string[] | null {
  const key = findScopeTag(scope, tag) || tag;
  if (!Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, key)) return null;
  return salesmanCodesList(scope.salesmanByTenant[key]);
}

export function salesmanCodeAllowedForTag(scope: TenantScope, tag: string, code: string): boolean {
  const allowed = allowedCodesForTag(scope, tag);
  if (allowed === null) return true;
  return codeInList(code, allowed);
}

function canonicalSalesmanCode(allowed: string[] | null, code: string): string {
  const needle = str(code);
  if (!needle || !allowed) return needle;
  for (let i = 0; i < allowed.length; i++) {
    if (str(allowed[i]).toLowerCase() === needle.toLowerCase()) return allowed[i];
  }
  return needle;
}

function pushSelectedCode(selected: Record<string, string[]>, tag: string, code: string) {
  if (!Object.prototype.hasOwnProperty.call(selected, tag)) selected[tag] = [];
  const list = selected[tag];
  const key = str(code).toLowerCase();
  for (let i = 0; i < list.length; i++) {
    if (str(list[i]).toLowerCase() === key) return;
  }
  list.push(code);
}

function catalogRowMatchesToken(row: SalesmanCatalogRow, token: string): boolean {
  const needle = str(token).toLowerCase();
  if (!needle) return false;
  if (str(row.slsman).toLowerCase() === needle) return true;
  const name = str(row.name);
  if (name.toLowerCase() === needle) return true;
  const paren = name.lastIndexOf(" (");
  if (paren > 0 && name.slice(0, paren).toLowerCase() === needle) return true;
  return false;
}

function catalogRowTag(scope: TenantScope, row: SalesmanCatalogRow): string | null {
  return findScopeTag(scope, str(row.tenantTag) || (scope.mode === "single" ? scope.primary.tag : ""));
}

/** Map a pair/bare token to in-scope codes for one tenant (code first, then catalog name). */
function resolveTokenCodesForTag(
  scope: TenantScope,
  tag: string,
  token: string,
  catalog: SalesmanCatalogRow[]
): string[] {
  if (salesmanCodeAllowedForTag(scope, tag, token)) {
    return [canonicalSalesmanCode(allowedCodesForTag(scope, tag), token)];
  }
  const out: string[] = [];
  const rows = Array.isArray(catalog) ? catalog : [];
  for (let i = 0; i < rows.length; i++) {
    if (catalogRowTag(scope, rows[i]) !== tag) continue;
    if (!catalogRowMatchesToken(rows[i], token)) continue;
    const code = str(rows[i].slsman);
    if (!code || !salesmanCodeAllowedForTag(scope, tag, code)) continue;
    const canonical = canonicalSalesmanCode(allowedCodesForTag(scope, tag), code);
    let seen = false;
    for (let c = 0; c < out.length; c++) {
      if (str(out[c]).toLowerCase() === canonical.toLowerCase()) {
        seen = true;
        break;
      }
    }
    if (!seen) out.push(canonical);
  }
  return out;
}

function expandBareSalesmanToken(
  scope: TenantScope,
  token: string,
  catalog: SalesmanCatalogRow[]
): Array<{ tag: string; code: string }> {
  const out: Array<{ tag: string; code: string }> = [];
  const seen: Record<string, boolean> = {};
  function push(tag: string, code: string) {
    const key = tag + "\0" + str(code).toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push({ tag: tag, code: code });
  }
  const rows = Array.isArray(catalog) ? catalog : [];
  let matched = false;
  for (let i = 0; i < rows.length; i++) {
    if (!catalogRowMatchesToken(rows[i], token)) continue;
    matched = true;
    const tag = catalogRowTag(scope, rows[i]);
    const code = str(rows[i].slsman);
    if (!tag || !code) continue;
    if (!salesmanCodeAllowedForTag(scope, tag, code)) continue;
    push(tag, canonicalSalesmanCode(allowedCodesForTag(scope, tag), code));
  }
  if (matched) return out;
  for (let i = 0; i < scope.tenantTags.length; i++) {
    const tag = scope.tenantTags[i];
    if (!salesmanCodeAllowedForTag(scope, tag, token)) continue;
    push(tag, canonicalSalesmanCode(allowedCodesForTag(scope, tag), token));
  }
  return out;
}

/**
 * Apply `?salesman=` onto TenantScope.
 * Combined: `cpg:X,bf:Y`. Bare codes expand to every allowed matching pair.
 * Tags with no selected pair become [] (no salesman-scoped rows).
 * Empty / all leaves the scope unchanged.
 */
export function narrowScopeBySalesmanSelection(
  scope: TenantScope,
  rawTokens: unknown,
  catalog?: SalesmanCatalogRow[] | null
): TenantScope {
  const tokens = uniqueSlsmanCodes(rawTokens);
  if (!tokens.length) return scope;

  const selected: Record<string, string[]> = {};
  for (let i = 0; i < scope.tenantTags.length; i++) selected[scope.tenantTags[i]] = [];

  let narrowed = false;
  const rows = Array.isArray(catalog) ? catalog : [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.indexOf(":") >= 0) {
      const pair = parseSalesmanPairToken(token);
      if (!pair) throw new TenantAuthError(400, INVALID_SALESMAN);
      const tag = findScopeTag(scope, pair.tag);
      if (!tag) throw new TenantAuthError(403, TENANT_NOT_IN_MEMBERSHIPS);
      const codes = resolveTokenCodesForTag(scope, tag, pair.code, rows);
      if (!codes.length) throw new TenantAuthError(403, SALESMAN_NOT_IN_SCOPE);
      for (let c = 0; c < codes.length; c++) pushSelectedCode(selected, tag, codes[c]);
      narrowed = true;
      continue;
    }
    const matches = expandBareSalesmanToken(scope, token, rows);
    if (!matches.length) throw new TenantAuthError(403, SALESMAN_NOT_IN_SCOPE);
    for (let m = 0; m < matches.length; m++) {
      pushSelectedCode(selected, matches[m].tag, matches[m].code);
    }
    narrowed = true;
  }

  if (!narrowed) return scope;
  return buildTenantScope({
    tenants: scope.tenants,
    salesmanByTenant: selected,
    demo: scope.demo,
    mode: scope.mode,
  });
}

export function salesmanUiFromTenantScope(scope: TenantScope): {
  salesmanUserType: "salesman" | "tenant_admin";
  salesmanReadOnly: boolean;
  salesmanAssignedCodes: string[];
} {
  const assigned: string[] = [];
  let restricted = 0;
  let unrestricted = 0;
  const combined = scope.mode === "combined";
  for (let i = 0; i < scope.tenantTags.length; i++) {
    const tag = scope.tenantTags[i];
    const codes = allowedCodesForTag(scope, tag);
    if (codes === null) {
      unrestricted += 1;
      continue;
    }
    restricted += 1;
    for (let c = 0; c < codes.length; c++) {
      assigned.push(combined ? tag + ":" + codes[c] : codes[c]);
    }
  }
  const salesmanUserType = restricted > 0 && unrestricted === 0 ? "salesman" : "tenant_admin";
  return {
    salesmanUserType: salesmanUserType,
    salesmanReadOnly: salesmanUserType === "salesman" && assigned.length === 1,
    salesmanAssignedCodes: assigned,
  };
}

export function formatSalesmanPairLabel(tag: string, code: string, name?: string): string {
  const prefix = str(tag).toUpperCase();
  const codeText = str(code);
  const label = str(name);
  if (label && label.toLowerCase() !== codeText.toLowerCase()) {
    return prefix + " \u2013 " + codeText + " \u00b7 " + label;
  }
  return prefix + " \u2013 " + codeText;
}

export function buildSalesmanFilterOptions(
  scope: TenantScope,
  rows: Array<{ value?: unknown; label?: unknown; tenant_tag?: unknown; tenantTag?: unknown; slsman?: unknown; name?: unknown }>
): Array<{ value: string; label: string; tenantTag: string }> {
  const combined = scope.mode === "combined";
  const out: Array<{ value: string; label: string; tenantTag: string }> = [];
  const seen: Record<string, boolean> = {};
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i] || {};
    const code = str(row.value != null ? row.value : row.slsman);
    if (!code) continue;
    const tag = findScopeTag(scope, str(row.tenantTag != null ? row.tenantTag : row.tenant_tag)) ||
      (combined ? "" : scope.primary.tag);
    if (!tag) continue;
    if (!salesmanCodeAllowedForTag(scope, tag, code)) continue;
    const name = str(row.label != null ? row.label : row.name) || code;
    const value = combined ? tag + ":" + code : code;
    const key = value.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push({
      value: value,
      label: combined ? formatSalesmanPairLabel(tag, code, name) : name,
      tenantTag: tag,
    });
  }
  return out;
}

function tokenIsAssignedCode(scope: TenantScope, token: string): boolean {
  if (token.indexOf(":") >= 0) {
    const pair = parseSalesmanPairToken(token);
    if (!pair) return false;
    const tag = findScopeTag(scope, pair.tag);
    if (!tag) return false;
    const allowed = allowedCodesForTag(scope, tag);
    if (allowed === null) return false;
    return codeInList(pair.code, allowed);
  }
  let matchedRestricted = false;
  for (let i = 0; i < scope.tenantTags.length; i++) {
    const allowed = allowedCodesForTag(scope, scope.tenantTags[i]);
    if (allowed === null) return false;
    if (codeInList(token, allowed)) matchedRestricted = true;
  }
  return matchedRestricted;
}

function selectionNeedsCatalog(scope: TenantScope, tokens: string[]): boolean {
  for (let i = 0; i < tokens.length; i++) {
    if (!tokenIsAssignedCode(scope, tokens[i])) return true;
  }
  return false;
}

async function loadSalesmanCatalogForScope(scope: TenantScope): Promise<SalesmanCatalogRow[]> {
  if (salesmanCatalogLoaderForTests) return salesmanCatalogLoaderForTests(scope);
  let sql;
  try {
    sql = getSql();
  } catch (err) {
    const msg = err && (err as Error).message ? String((err as Error).message) : "";
    if (msg.indexOf("DATABASE_URL") >= 0) return [];
    throw err;
  }
  const { loadInvoiceSalesmanCatalog } = await import("./invoiceSalesmanResolve");
  return loadInvoiceSalesmanCatalog(sql as any, scope.primary.tag, scope);
}

export async function applySalesmanSelectionToScope(
  scope: TenantScope,
  rawTokens: unknown
): Promise<TenantScope> {
  const tokens = uniqueSlsmanCodes(
    Array.isArray(rawTokens) ? rawTokens : String(rawTokens == null ? "" : rawTokens).split(",")
  );
  if (!tokens.length) return scope;
  let catalog: SalesmanCatalogRow[] = [];
  if (selectionNeedsCatalog(scope, tokens)) {
    catalog = await loadSalesmanCatalogForScope(scope);
  }
  return narrowScopeBySalesmanSelection(scope, tokens, catalog);
}

export async function applyRequestSalesmanSelection(scope: TenantScope, req: Request): Promise<TenantScope> {
  let salesmanTokens: string[] = [];
  try {
    salesmanTokens = parseSalesmanPairParam(new URL(req.url).searchParams);
  } catch {
    salesmanTokens = [];
  }
  return applySalesmanSelectionToScope(scope, salesmanTokens);
}

export type SalesmanUnnest = {
  tags: string[];
  restricted: boolean[];
  codesCsv: string[];
  needed: boolean;
};

/**
 * Neon-bindable form of salesmanPredicateSql.
 * needed=false when every tenant is unrestricted (skip the extra AND).
 */
export function salesmanByTenantUnnest(scope: TenantScope): SalesmanUnnest {
  if (!scope || !scope.tenants || !scope.tenants.length || !scope.tenantTags || !scope.tenantTags.length) {
    throwEmptyScope();
  }
  const tags = scope.tenantTags.slice();
  const restricted: boolean[] = [];
  const codesCsv: string[] = [];
  let needed = false;
  for (let i = 0; i < tags.length; i++) {
    const codes = salesmanCodesList(
      Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, tags[i])
        ? scope.salesmanByTenant[tags[i]]
        : null
    );
    if (codes === null) {
      restricted.push(false);
      codesCsv.push("");
    } else {
      needed = true;
      restricted.push(true);
      codesCsv.push(codes.join(","));
    }
  }
  return { tags: tags, restricted: restricted, codesCsv: codesCsv, needed: needed };
}

function salesmanColumnSql(column: string | undefined): string {
  const col = str(column) || "slsman";
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(col)) {
    throw new Error("Invalid salesman column");
  }
  return col;
}

/**
 * Per-tenant salesman EXISTS over unnest(tags, restricted, codesCsv).
 * Skip entirely (return "") when no tenant is restricted.
 * [] codes → restricted with empty csv (matches no rows).
 * Empty tenant set throws.
 *
 * EXISTS (SELECT 1 FROM unnest($tags::text[], $restricted::bool[], $codesCsv::text[]) s(tag,r,c)
 *   WHERE TRIM(h.tenant_id::text)=s.tag
 *     AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(NULLIF(s.c, '')), ','))))
 */
export function salesmanPredicateSql(
  alias: string,
  scope: TenantScope,
  params: unknown[],
  column?: string
): string {
  assertSalesmanAliasNotDetail(alias);
  const packed = salesmanByTenantUnnest(scope);
  if (!packed.needed) return "";
  const col = salesmanColumnSql(column);
  const tagsSql = pushParam(params, packed.tags);
  const restSql = pushParam(params, packed.restricted);
  const csvSql = pushParam(params, packed.codesCsv);
  return (
    "EXISTS (SELECT 1 FROM unnest(" +
    tagsSql +
    "::text[], " +
    restSql +
    "::boolean[], " +
    csvSql +
    "::text[]) s(tag, r, c) WHERE TRIM(" +
    alias +
    ".tenant_id::text) = s.tag AND (NOT s.r OR LOWER(TRIM(" +
    alias +
    "." +
    col +
    ")) = ANY(string_to_array(LOWER(NULLIF(s.c, '')), ','))))"
  );
}

/** One-tenant single scope with that tenant's salesman list. Combined fan-out uses this. */
export function sliceScopeToSingleTenant(scope: TenantScope, tag: string): TenantScope {
  const wanted = str(tag);
  let tenant: TenantRef | null = null;
  for (let i = 0; i < scope.tenants.length; i++) {
    if (scope.tenants[i].tag === wanted || scope.tenants[i].tag.toLowerCase() === wanted.toLowerCase()) {
      tenant = scope.tenants[i];
      break;
    }
  }
  if (!tenant) throwEmptyScope();
  const salesmanByTenant: Record<string, string[] | null> = {};
  salesmanByTenant[tenant.tag] = Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, tenant.tag)
    ? scope.salesmanByTenant[tenant.tag]
    : null;
  return buildTenantScope({
    tenants: [tenant],
    salesmanByTenant: salesmanByTenant,
    demo: scope.demo,
    mode: "single",
  });
}

export function buildTenantScope(opts: {
  tenants: TenantRef[];
  salesmanByTenant?: Record<string, string[] | null>;
  demo?: boolean;
  mode?: "combined" | "single";
}): TenantScope {
  const tenants = sortTenantRefs(opts.tenants.filter(function (row) {
    return !!(row && str(row.id) && str(row.tag));
  }));
  if (!tenants.length) throwEmptyScope();
  const tenantIds: string[] = [];
  const tenantTags: string[] = [];
  const salesmanByTenant: Record<string, string[] | null> = {};
  for (let i = 0; i < tenants.length; i++) {
    tenantIds.push(tenants[i].id);
    tenantTags.push(tenants[i].tag);
    const incoming = opts.salesmanByTenant && Object.prototype.hasOwnProperty.call(opts.salesmanByTenant, tenants[i].tag)
      ? opts.salesmanByTenant[tenants[i].tag]
      : null;
    salesmanByTenant[tenants[i].tag] = salesmanCodesList(incoming);
  }
  const demo = !!opts.demo;
  const mode = demo ? "single" : opts.mode || (tenants.length > 1 ? "combined" : "single");
  return {
    mode: mode,
    tenants: tenants,
    tenantIds: tenantIds,
    tenantTags: tenantTags,
    salesmanByTenant: salesmanByTenant,
    demo: demo,
    cacheKey: tenantScopeCacheKey(tenantTags, salesmanByTenant, demo),
    primary: tenants[0],
  };
}

export function findAccessibleTenant(tenants: TenantRef[], requested: string | null | undefined): TenantRef | null {
  const wanted = str(requested);
  if (!wanted || wanted.toLowerCase() === ALL_TENANTS_SELECTION) return null;
  const lower = wanted.toLowerCase();
  for (let i = 0; i < tenants.length; i++) {
    if (tenants[i].id === wanted) return tenants[i];
    if (tenants[i].tag === wanted) return tenants[i];
    if (tenants[i].tag.toLowerCase() === lower) return tenants[i];
  }
  return null;
}

function pushTenantToken(out: string[], value: unknown): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) pushTenantToken(out, value[i]);
    return;
  }
  const raw = str(value);
  if (raw) out.push(raw);
}

/** Distinct selector strings, case-insensitive. More than one → 403, never first-wins. */
export function uniqueTenantSelectorTokens(tokens: string[]): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < tokens.length; i++) {
    const raw = str(tokens[i]);
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(raw);
  }
  if (out.length > 1) {
    throw new TenantAuthError(403, TENANT_NOT_IN_MEMBERSHIPS);
  }
  return out;
}

export function collectSearchTenantTokens(search: URLSearchParams | null | undefined): string[] {
  if (!search) return [];
  const out: string[] = [];
  for (let i = 0; i < TENANT_REQUEST_PARAM_KEYS.length; i++) {
    const all = search.getAll(TENANT_REQUEST_PARAM_KEYS[i]);
    for (let j = 0; j < all.length; j++) pushTenantToken(out, all[j]);
  }
  return out;
}

export function tenantTokensFromUnknown(value: unknown): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const rec = value as Record<string, unknown>;
  const out: string[] = [];
  for (let i = 0; i < TENANT_REQUEST_PARAM_KEYS.length; i++) {
    pushTenantToken(out, rec[TENANT_REQUEST_PARAM_KEYS[i]]);
  }
  return uniqueTenantSelectorTokens(out);
}

export function requestTenantTokens(request: Request): string[] {
  let search: URLSearchParams;
  try {
    search = new URL(request.url).searchParams;
  } catch {
    return [];
  }
  return uniqueTenantSelectorTokens(collectSearchTenantTokens(search));
}

export function requestedTenantFromSearch(search: URLSearchParams | null | undefined): string | null {
  if (!search) return null;
  const tokens = uniqueTenantSelectorTokens(collectSearchTenantTokens(search));
  if (!tokens.length) return null;
  if (tokens[0].toLowerCase() === ALL_TENANTS_SELECTION) return null;
  return tokens[0];
}

export function requestedTenantFromRequest(request: Request | null | undefined): string | null {
  if (!request) return null;
  try {
    return requestedTenantFromSearch(new URL(request.url).searchParams);
  } catch (e) {
    if (e instanceof TenantAuthError) throw e;
    return null;
  }
}

function requestDemoCookie(request: Request | null | undefined): string | null {
  if (!request) return null;
  const raw = request.headers.get("cookie") || request.headers.get("Cookie") || "";
  const parts = raw.split(";");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (part.indexOf(DEMO_COOKIE + "=") === 0) {
      try {
        return decodeURIComponent(part.slice(DEMO_COOKIE.length + 1)).trim();
      } catch {
        return part.slice(DEMO_COOKIE.length + 1).trim();
      }
    }
  }
  return null;
}

export function sessionLooksDemo(session: TenantScopeSession, request?: Request | null): boolean {
  if (isForcedDemoUser({ forceDemo: !!session.forceDemo, username: session.username || "" })) return true;
  if (session.demoMode) return true;
  if (session.isMaster && parseDemoFlag(requestDemoCookie(request))) return true;
  return false;
}

export function jwtTenantSelection(session: TenantScopeSession): string | null {
  const raw = str(session.tenantSelection);
  if (raw) return raw;
  const allowed = Array.isArray(session.allowedTenantIds) ? session.allowedTenantIds.filter(Boolean) : [];
  if (!session.isMaster && allowed.length > 1) return ALL_TENANTS_SELECTION;
  return str(session.tenantId) || null;
}

/**
 * Per-user surfaces that may list across the caller's memberships.
 * Combined ('All my tenants') must not 400 Pick one tenant here.
 */
const COMBINED_SAFE_LEGACY_PATHS = ["/api/ask/saved", "/api/ask/schedules"];

export function isCombinedSafeLegacyPath(request?: Request | null): boolean {
  if (!request) return false;
  let path = "";
  try {
    path = new URL(request.url).pathname;
  } catch {
    return false;
  }
  for (let i = 0; i < COMBINED_SAFE_LEGACY_PATHS.length; i++) {
    const prefix = COMBINED_SAFE_LEGACY_PATHS[i];
    if (path === prefix || path.startsWith(prefix + "/")) return true;
  }
  return false;
}

/**
 * Legacy helpers refuse combined mode (400 Pick one tenant).
 * Master / Demo / forceDemo / single-tenant are never combined.
 */
export function shouldBlockLegacyCombined(
  session: TenantScopeSession,
  request?: Request | null
): boolean {
  if (session.isMaster) return false;
  if (sessionLooksDemo(session, request)) return false;
  const tokens = request ? requestTenantTokens(request) : [];
  const narrowed = tokens.some(function (token) {
    return token.toLowerCase() !== ALL_TENANTS_SELECTION;
  });
  if (narrowed) return false;
  const jwtSel = jwtTenantSelection(session);
  if (jwtSel && jwtSel.toLowerCase() !== ALL_TENANTS_SELECTION) return false;
  const allowed = Array.isArray(session.allowedTenantIds) ? session.allowedTenantIds.filter(Boolean) : [];
  return allowed.length > 1;
}

function jwtFallbackTenants(session: TenantScopeSession): TenantRef[] {
  const primary: TenantRef = {
    id: str(session.tenantId),
    tag: str(session.tenantCompanyTag),
    name: str(session.tenantName) || str(session.tenantCompanyTag),
  };
  if (!primary.id || !primary.tag) return [];
  return [primary];
}

async function verifiedJwtFallbackTenants(session: TenantScopeSession): Promise<TenantRef[]> {
  const fallback = jwtFallbackTenants(session);
  if (!fallback.length) return [];
  const { lookupActiveSessionTenant } = await import("./auth/activeSessionTenant");
  const live = await lookupActiveSessionTenant(session.tenantId);
  if (!live) return [];
  return [
    {
      id: live.id,
      tag: str(live.company_tag) && live.company_tag !== live.id ? live.company_tag : fallback[0].tag,
      name: str(live.name) && live.name !== live.id ? live.name : fallback[0].name,
    },
  ];
}

async function queryMembershipTenants(userId: string): Promise<TenantRef[]> {
  const uid = str(userId);
  if (!uid) return [];
  const sql = getSql();
  const rows = await sql`
    SELECT t.id, t.name, t.company_tag
    FROM public.memberships m
    INNER JOIN public.tenants t ON t.id = m.tenant_id
    WHERE CAST(m.user_id AS text) = ${uid}
      AND t.active IS TRUE
      AND t.deleted_at IS NULL
  `;
  const out: TenantRef[] = [];
  if (!Array.isArray(rows)) return out;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    const id = str(row.id);
    const tag = str(row.company_tag || row.companyTag);
    if (!id || !tag) continue;
    out.push({
      id: id,
      tag: tag,
      name: str(row.name) || tag,
    });
  }
  return sortTenantRefs(out);
}

/**
 * Live memberships for this user. Test loaders bypass the TTL cache so a
 * revoke in the next request is visible immediately. Production reads are
 * cached ≤60s (MEMBERSHIP_TTL_MS / liveSessionTtlMs).
 */
export async function listLiveMembershipTenants(userId: string): Promise<TenantRef[]> {
  const uid = str(userId);
  if (!uid) return [];
  if (membershipLoaderForTests) {
    return sortTenantRefs(await membershipLoaderForTests(uid));
  }
  const now = Date.now();
  const hit = membershipTtlCache.get(uid);
  if (hit && now - hit.at <= liveSessionTtlMs()) return hit.tenants;
  const existing = membershipInflight.get(uid);
  if (existing) return existing;
  const pending = (async function () {
    try {
      const listed = await queryMembershipTenants(uid);
      rememberLiveMemberships(uid, listed);
      return listed;
    } catch (e) {
      console.error("[tenant-scope] memberships query failed", e);
      throw new TenantAuthError(503, "Tenant memberships unavailable");
    }
  })();
  membershipInflight.set(uid, pending);
  try {
    return await pending;
  } finally {
    membershipInflight.delete(uid);
  }
}

async function loadAccessibleTenants(session: TenantScopeSession): Promise<TenantRef[]> {
  if (session.isMaster) {
    const only = await verifiedJwtFallbackTenants(session);
    if (!only.length) {
      throw new TenantAuthError(403, "Select a tenant");
    }
    return only;
  }
  if (str(session.userId) && !sessionLooksDemo(session)) {
    await assertLiveSessionUser(session.userId);
  }
  const listed = await listLiveMembershipTenants(session.userId);
  if (listed.length) return listed;
  // Revoked-all (and internal owner briefs): never fall back to the JWT tenant.
  // A leftover login tenant would keep returning that tenant's data with 200.
  if (session.forbidJwtTenantFallback) {
    throw new TenantAuthError(403, "Forbidden");
  }
  // Production: empty live set is 403. Route tests that mock SQL without a
  // memberships table still use the JWT tenant (inject hook, no membership loader).
  // Revoke tests inject an empty loader and do not take this path.
  if (isLiveSessionUserTestHook() && !membershipLoaderForTests) {
    const fallback = await verifiedJwtFallbackTenants(session);
    if (fallback.length) return fallback;
  }
  throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
}

async function loadSalesmanByTenant(
  session: TenantScopeSession,
  tenants: TenantRef[],
  demo: boolean
): Promise<Record<string, string[] | null>> {
  const out: Record<string, string[] | null> = {};
  for (let i = 0; i < tenants.length; i++) out[tenants[i].tag] = null;
  if (session.isMaster || demo) return out;

  let readable = true;
  if (scopeReadableForTests) {
    readable = await scopeReadableForTests();
  } else {
    readable = await ensureUserSalesmanScopeSchema();
  }
  if (!readable) {
    throw new SalesmanScopeUnavailableError("scope_table");
  }

  let rows: UserSalesmanScopeRow[] = [];
  try {
    rows = salesmanLoaderForTests
      ? await salesmanLoaderForTests(session.userId)
      : await loadUserSalesmanScopes(session.userId);
  } catch (e: unknown) {
    if (e && typeof e === "object" && "name" in e && (e as { name?: string }).name === "SalesmanScopeUnavailableError") {
      throw e;
    }
    throw new SalesmanScopeUnavailableError("scope_table", e);
  }

  const byId: Record<string, UserSalesmanScopeRow> = {};
  for (let i = 0; i < rows.length; i++) {
    byId[rows[i].tenantId] = rows[i];
  }
  for (let i = 0; i < tenants.length; i++) {
    const row = byId[tenants[i].id];
    if (!row) {
      out[tenants[i].tag] = null;
      continue;
    }
    if (row.userType === "salesman") {
      out[tenants[i].tag] = Array.isArray(row.slsmanCodes) ? row.slsmanCodes.slice() : [];
    } else {
      out[tenants[i].tag] = null;
    }
  }
  return out;
}

function assertTokensInAccess(tenants: TenantRef[], tokens: string[]): void {
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.toLowerCase() === ALL_TENANTS_SELECTION) continue;
    if (!findAccessibleTenant(tenants, token)) {
      throw new TenantAuthError(403, TENANT_NOT_IN_MEMBERSHIPS);
    }
  }
}

export async function assertTenantTokenList(
  session: SessionTenant | TenantScopeSession,
  tokens: string[]
): Promise<void> {
  const unique = uniqueTenantSelectorTokens(tokens);
  if (!unique.length) return;
  const scoped: TenantScopeSession = {
    userId: str(session.userId),
    username: str(session.username),
    isMaster: !!session.isMaster,
    forceDemo: !!session.forceDemo,
    demoMode: !!(session as TenantScopeSession).demoMode,
    tenantId: str(session.tenantId),
    tenantCompanyTag: str(session.tenantCompanyTag),
    tenantName: str(session.tenantName),
    allowedTenantIds: Array.isArray(session.allowedTenantIds) ? session.allowedTenantIds : [],
    tenantSelection: (session as TenantScopeSession).tenantSelection,
  };
  const accessible = await loadAccessibleTenants(scoped);
  assertTokensInAccess(accessible, unique);
}

export async function assertRequestTenantParams(
  session: SessionTenant | TenantScopeSession,
  request: Request | null | undefined
): Promise<void> {
  if (!request) return;
  const scoped: TenantScopeSession = {
    userId: str(session.userId),
    username: str(session.username),
    isMaster: !!session.isMaster,
    forceDemo: !!session.forceDemo,
    demoMode: !!(session as TenantScopeSession).demoMode,
    tenantId: str(session.tenantId),
    tenantCompanyTag: str(session.tenantCompanyTag),
    tenantName: str(session.tenantName),
    allowedTenantIds: Array.isArray(session.allowedTenantIds) ? session.allowedTenantIds : [],
    tenantSelection: (session as TenantScopeSession).tenantSelection,
  };
  if (scoped.isMaster || sessionLooksDemo(scoped, request)) return;
  await assertTenantTokenList(session, requestTenantTokens(request));
}

export async function resolveTenantScope(
  session: SessionTenant | TenantScopeSession,
  requestedTenantId?: string | null
): Promise<TenantScope> {
  const { runWithActiveTenantRequestCache, installLiveSessionTenantForTests } = await import(
    "./auth/activeSessionTenantState"
  );
  const { runWithLiveSessionUserRequestCache } = await import("./auth/liveSessionUser");
  if (membershipLoaderForTests) installLiveSessionTenantForTests();
  return runWithActiveTenantRequestCache(function () {
    return runWithLiveSessionUserRequestCache(function () {
      return resolveTenantScopeInner(session, requestedTenantId);
    });
  });
}

async function resolveTenantScopeInner(
  session: SessionTenant | TenantScopeSession,
  requestedTenantId?: string | null
): Promise<TenantScope> {
  const scoped: TenantScopeSession = {
    userId: str(session.userId),
    username: str(session.username),
    isMaster: !!session.isMaster,
    forceDemo: !!session.forceDemo,
    demoMode: !!(session as TenantScopeSession).demoMode,
    tenantId: str(session.tenantId),
    tenantCompanyTag: str(session.tenantCompanyTag),
    tenantName: str(session.tenantName),
    allowedTenantIds: Array.isArray(session.allowedTenantIds) ? session.allowedTenantIds : [],
    tenantSelection: (session as TenantScopeSession).tenantSelection,
    userType: session.userType,
    slsmanCodes: session.slsmanCodes,
    forbidJwtTenantFallback: !!(session as TenantScopeSession).forbidJwtTenantFallback,
  };

  if (scoped.tenantId && !scoped.forbidJwtTenantFallback) {
    const { lookupActiveSessionTenant } = await import("./auth/activeSessionTenant");
    const live = await lookupActiveSessionTenant(scoped.tenantId);
    if (!live) {
      throw new TenantAuthError(403, "Select a tenant");
    }
  }

  const demo = sessionLooksDemo(scoped);
  if (demo || scoped.isMaster) {
    const tenants = await verifiedJwtFallbackTenants(scoped);
    if (!tenants.length) {
      throw new TenantAuthError(403, "Select a tenant");
    }
    const chosen = tenants[0];
    return buildTenantScope({
      tenants: [chosen],
      salesmanByTenant: { [chosen.tag]: null },
      demo: demo,
      mode: "single",
    });
  }

  const accessible = await loadAccessibleTenants(scoped);
  if (!accessible.length) {
    throw new TenantAuthError(403, "Select a tenant");
  }

  const requested = str(requestedTenantId) || jwtTenantSelection(scoped) || "";
  let selected = accessible;
  let mode: "combined" | "single" = accessible.length > 1 ? "combined" : "single";
  if (requested && requested.toLowerCase() !== ALL_TENANTS_SELECTION) {
    const match = findAccessibleTenant(accessible, requested);
    if (!match) {
      throw new TenantAuthError(403, TENANT_NOT_IN_MEMBERSHIPS);
    }
    selected = [match];
    mode = "single";
  }

  const salesmanByTenant = await loadSalesmanByTenant(scoped, selected, demo);
  return buildTenantScope({
    tenants: selected,
    salesmanByTenant: salesmanByTenant,
    demo: demo,
    mode: selected.length > 1 ? "combined" : mode,
  });
}

async function productIdsForTenant(tenantId: string): Promise<string[]> {
  if (productAccessLoaderForTests) return productAccessLoaderForTests(tenantId);
  return loadAllowedProductIds(tenantId);
}

function tenantIdsHasProduct(ids: string[], productId: string): boolean {
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] === productId) return true;
  }
  return false;
}

/** Remaining tenants must be a subset of the input. Never widen. */
export function tenantScopeIsSubset(input: TenantScope, output: TenantScope): boolean {
  if (!input || !output || !input.tenants || !output.tenants) return false;
  const allowedIds: Record<string, true> = {};
  const allowedTags: Record<string, true> = {};
  for (let i = 0; i < input.tenants.length; i++) {
    allowedIds[input.tenants[i].id] = true;
    allowedTags[input.tenants[i].tag] = true;
  }
  for (let j = 0; j < output.tenants.length; j++) {
    if (!allowedIds[output.tenants[j].id] || !allowedTags[output.tenants[j].tag]) return false;
  }
  for (let k = 0; k < output.tenantIds.length; k++) {
    if (!allowedIds[output.tenantIds[k]]) return false;
  }
  for (let t = 0; t < output.tenantTags.length; t++) {
    if (!allowedTags[output.tenantTags[t]]) return false;
  }
  return output.tenants.length <= input.tenants.length;
}

function assertTenantScopeIsSubset(input: TenantScope, output: TenantScope): void {
  if (!tenantScopeIsSubset(input, output)) {
    throw new Error("narrowScopeByProductAccess must not widen tenant scope");
  }
}

export function productExclusionNote(row: { name?: string; tag?: string; productLabel?: string }): string {
  const name = str(row.name) || str(row.tag) || "Tenant";
  const label = str(row.productLabel) || "product";
  return name + " excluded: no " + label + " access";
}

export function productExclusionPayloads(exclusions: ProductExclusion[] | undefined): ProductExclusionPayload[] {
  if (!exclusions || !exclusions.length) return [];
  const out: ProductExclusionPayload[] = [];
  for (let i = 0; i < exclusions.length; i++) {
    const row = exclusions[i];
    out.push({
      name: row.name,
      tag: row.tag,
      productId: row.productId,
      productLabel: row.productLabel,
      note: productExclusionNote(row),
    });
  }
  return out;
}

export function withProductExclusions<T extends object>(
  data: T,
  exclusions: ProductExclusion[] | undefined
): T & { excludedTenants?: ProductExclusionPayload[] } {
  const rows = productExclusionPayloads(exclusions);
  if (!rows.length) return data;
  return Object.assign({}, data, { excludedTenants: rows });
}

type ProductGateSession = {
  isMaster?: boolean;
  forceDemo?: boolean;
  username?: string;
  productsByTenant?: Record<string, string[]>;
  tenantId?: string;
};

function productLabelForId(productId: string): string {
  if (isProductAccessId(productId)) return PRODUCT_ACCESS_LABELS[productId];
  return productId;
}

/**
 * Combined mode: drop tenants that do not entitle `productId` and continue
 * with the reduced scope. Empty remainder → null (403). Single-tenant
 * product-off stays 403. Master / Demo stay unrestricted. The result is
 * always a subset of the input tenants.
 */
export async function narrowScopeByProductAccess(
  session: ProductGateSession,
  scope: TenantScope,
  productId: string
): Promise<NarrowedProductScope | null> {
  if (!isProductAccessId(productId)) return null;
  if (sessionAllowsMaster(session) || sessionAllowsDemoProducts(session)) {
    return { scope: scope, excluded: [] };
  }
  if (scope.mode !== "combined" && scope.tenantIds.length === 1) {
    const tenantId = scope.tenantIds[0];
    const fromClaim = productIdsForTenantClaim(session.productsByTenant, tenantId);
    const ids = fromClaim != null ? fromClaim : await productIdsForTenant(tenantId);
    return tenantIdsHasProduct(ids, productId) ? { scope: scope, excluded: [] } : null;
  }

  const productLabel = productLabelForId(productId);
  const kept: TenantRef[] = [];
  const excluded: ProductExclusion[] = [];
  for (let i = 0; i < scope.tenants.length; i++) {
    const tenant = scope.tenants[i];
    const ids = await productIdsForTenant(tenant.id);
    if (tenantIdsHasProduct(ids, productId)) {
      kept.push(tenant);
    } else {
      excluded.push({
        id: tenant.id,
        tag: tenant.tag,
        name: tenant.name,
        productId: productId,
        productLabel: productLabel,
      });
    }
  }
  if (!kept.length) return null;
  if (!excluded.length) return { scope: scope, excluded: [] };

  const salesmanByTenant: Record<string, string[] | null> = {};
  for (let i = 0; i < kept.length; i++) {
    const tag = kept[i].tag;
    salesmanByTenant[tag] = Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, tag)
      ? scope.salesmanByTenant[tag]
      : null;
  }
  const narrowed = buildTenantScope({
    tenants: kept,
    salesmanByTenant: salesmanByTenant,
    demo: scope.demo,
    mode: kept.length > 1 ? "combined" : "single",
  });
  assertTenantScopeIsSubset(scope, narrowed);
  return { scope: narrowed, excluded: excluded };
}

/**
 * Combined mode: at least one selected tenant must entitle `productId`.
 * Single tenant uses productsByTenant[tenantId] when present, else the DB.
 * Master / Demo stay unrestricted.
 */
export async function tenantScopeHasProductAccess(
  session: ProductGateSession,
  scope: TenantScope,
  productId: string
): Promise<boolean> {
  const narrowed = await narrowScopeByProductAccess(session, scope, productId);
  return !!narrowed;
}

async function gateScopeByProduct(
  session: ProductGateSession,
  scope: TenantScope,
  req: Request
): Promise<
  { ok: true; scope: TenantScope; productExclusions: ProductExclusion[] } | { ok: false; response: NextResponse }
> {
  let productPath = "";
  try {
    productPath = new URL(req.url).pathname;
  } catch {
    productPath = "";
  }
  const productId = productPath ? gatedProductIdForPath(productPath) : null;
  if (!productId) return { ok: true, scope: scope, productExclusions: [] };
  const narrowed = await narrowScopeByProductAccess(session, scope, productId);
  if (!narrowed) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { ok: true, scope: narrowed.scope, productExclusions: narrowed.excluded };
}

function productGateSessionFromTenant(tenant: SessionTenant | null | undefined): ProductGateSession {
  return {
    isMaster: !!(tenant && tenant.isMaster),
    forceDemo: !!(tenant && tenant.forceDemo),
    username: tenant && tenant.username ? String(tenant.username) : "",
    productsByTenant: tenant && tenant.productsByTenant ? tenant.productsByTenant : undefined,
    tenantId: tenant && tenant.tenantId ? String(tenant.tenantId) : "",
  };
}

function internalOwnerActorUserId(actor: InternalBriefActor | null): string {
  if (!actor || actor.kind !== "user") return "";
  if (actor.isMaster || actor.forceDemo) return "";
  return str(actor.userId);
}

function internalRequestedTenant(req: Request, companyTag: string): string {
  const requested = requestedTenantFromRequest(req);
  if (requested) return requested;
  if (companyTag && companyTag.toLowerCase() !== ALL_TENANTS_SELECTION) return companyTag;
  return ALL_TENANTS_SELECTION;
}

/**
 * Owner-actor internal briefs: salesmanByTenant comes from user_salesman_scope
 * per membership (same as the session path), not from a single actor snapshot.
 * A mixed tenant_admin + salesman user stays restricted on the salesman tenant
 * even when the header was encoded for the admin tenant.
 */
async function resolveInternalOwnerTenantScope(
  req: Request,
  actor: InternalBriefActor,
  companyTag: string
): Promise<TenantScope> {
  const userId = internalOwnerActorUserId(actor);
  const wanted = internalRequestedTenant(req, companyTag);
  const session: TenantScopeSession = {
    userId: userId,
    username: "",
    isMaster: false,
    forceDemo: false,
    tenantId: wanted !== ALL_TENANTS_SELECTION ? wanted : "",
    tenantCompanyTag: companyTag && companyTag.toLowerCase() !== ALL_TENANTS_SELECTION ? companyTag : "",
    tenantName: "",
    allowedTenantIds: [],
    tenantSelection: wanted === ALL_TENANTS_SELECTION ? ALL_TENANTS_SELECTION : wanted,
    userType: actor.userType ? String(actor.userType) : "tenant_admin",
    slsmanCodes: Array.isArray(actor.slsmanCodes) ? actor.slsmanCodes : [],
    forbidJwtTenantFallback: true,
  };
  return applyRequestSalesmanSelection(await resolveTenantScope(session, wanted), req);
}

export async function requireApiTenantScope(
  req: Request,
  opts?: { ignorePeek?: boolean }
): Promise<
  | { ok: true; scope: TenantScope; tenant: SessionTenant | null; productExclusions: ProductExclusion[] }
  | { ok: false; response: NextResponse }
> {
  const { runWithActiveTenantRequestCache } = await import("./auth/activeSessionTenantState");
  const { runWithLiveSessionUserRequestCache } = await import("./auth/liveSessionUser");
  return runWithActiveTenantRequestCache(function () {
    return runWithLiveSessionUserRequestCache(function () {
      return requireApiTenantScopeInner(req, opts);
    });
  });
}

async function requireApiTenantScopeInner(
  req: Request,
  opts?: { ignorePeek?: boolean }
): Promise<
  | { ok: true; scope: TenantScope; tenant: SessionTenant | null; productExclusions: ProductExclusion[] }
  | { ok: false; response: NextResponse }
> {
  const peeked = opts && opts.ignorePeek ? undefined : peekBoundTenantScopeForRequest(req);
  if (peeked) {
    try {
      const scope = await applyRequestSalesmanSelection(peeked.scope as TenantScope, req);
      return { ok: true, scope: scope, tenant: peeked.tenant, productExclusions: [] };
    } catch (e) {
      if (e instanceof TenantAuthError) {
        return { ok: false, response: tenantAuthErrorResponse(e) };
      }
      throw e;
    }
  }
  if (isInternalBriefRequest(req)) {
    const applied = applyInternalBriefActorOrDeny(req);
    if (!applied.ok) {
      return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    }
    const actor = readInternalBriefActor(req);
    const companyTag = str(req.headers.get(INTERNAL_BRIEF_COMPANY_TAG_HEADER));
    if (internalOwnerActorUserId(actor)) {
      try {
        const scope = await resolveInternalOwnerTenantScope(req, actor as InternalBriefActor, companyTag);
        return { ok: true, scope: scope, tenant: null, productExclusions: [] };
      } catch (e) {
        if (e instanceof TenantAuthError) {
          return { ok: false, response: tenantAuthErrorResponse(e) };
        }
        if (e && typeof e === "object" && "name" in e && (e as { name?: string }).name === "SalesmanScopeUnavailableError") {
          return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
        }
        throw e;
      }
    }
    if (!companyTag) {
      return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 400 }) };
    }
    const ref: TenantRef = { id: companyTag, tag: companyTag, name: companyTag };
    const scope = buildTenantScope({
      tenants: [ref],
      salesmanByTenant: { [companyTag]: salesmanByTenantCodesFromScope(applied.salesmanScope) },
      demo: false,
      mode: "single",
    });
    return { ok: true, scope: scope, tenant: null, productExclusions: [] };
  }

  try {
    const { loadSessionTenant } = await import("./auth/sessionTenant");
    const tenant = await loadSessionTenant();
    await assertRequestTenantParams(tenant, req);
    const requested = requestedTenantFromRequest(req);
    let scope = await applyRequestSalesmanSelection(await resolveTenantScope(tenant, requested), req);
    if (scope.mode === "combined") {
      bindRequestSalesmanScope({
        hasSession: true,
        scope: querySalesmanScope(scope),
      });
    }
    const gated = await gateScopeByProduct(productGateSessionFromTenant(tenant), scope, req);
    if (!gated.ok) return gated;
    return { ok: true, scope: gated.scope, tenant: tenant, productExclusions: gated.productExclusions };
  } catch (e) {
    if (e instanceof TenantAuthError) {
      return { ok: false, response: tenantAuthErrorResponse(e) };
    }
    if (e && typeof e === "object" && "name" in e && (e as { name?: string }).name === "SalesmanScopeUnavailableError") {
      return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    }
    throw e;
  }
}
