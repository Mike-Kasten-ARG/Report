/**
 * Demo product-line codes.
 *
 * Labels already use overlayProductLine (word bank). Codes (id / value /
 * productLine= params) must be a unique, invertible alias so 3M / ABB /
 * AMAZON never appear in Demo responses or URLs.
 *
 * Alias generation goes through local demoAlias(kind, key, opts?) — same
 * signature Coder 3's app/lib/demo/aliases.ts will export. Swap this file's
 * demoAlias to `import { demoAlias } from "./aliases"` when that PR lands.
 * Do not add aliases.ts here.
 */

import * as React from "react";

export type DemoAliasKind = "customer" | "salesman" | "vendor" | "productLine" | string;

export type DemoAliasOpts = {
  prefix?: string;
};

const PRODUCT_LINE_WORDS = [
  "ALDER",
  "BEACON",
  "CEDAR",
  "FLINT",
  "GROVE",
  "IVORY",
  "KEEL",
  "LUMEN",
  "RIDGE",
  "VALE",
  "WILLOW",
  "UMBER",
];

const ALIAS_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const PRODUCT_LINE_ALIAS_RE = new RegExp(
  "^(" + PRODUCT_LINE_WORDS.join("|") + ")-[" + ALIAS_LETTERS + "]{2}$"
);

export function normalizeAliasKey(value: unknown): string {
  return String(value == null ? "" : value).trim().toLowerCase();
}

function fnv1a(key: string): number {
  let h = 2166136261;
  const raw = String(key || "");
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function encodeProductLineAlias(h: number): string {
  const word = PRODUCT_LINE_WORDS[h % PRODUCT_LINE_WORDS.length];
  const a = ALIAS_LETTERS[Math.floor(h / PRODUCT_LINE_WORDS.length) % ALIAS_LETTERS.length];
  const b =
    ALIAS_LETTERS[
      Math.floor(h / (PRODUCT_LINE_WORDS.length * ALIAS_LETTERS.length)) % ALIAS_LETTERS.length
    ];
  return word + "-" + a + b;
}

/**
 * Local stand-in for Coder 3 `demoAlias`. Deterministic FNV over
 * normalized kind+key. Product-line kind yields WORD-XX (no brand).
 */
function demoAlias(kind: DemoAliasKind, key: string, opts?: DemoAliasOpts): string {
  const raw = String(key == null ? "" : key).trim();
  if (!raw) return "";
  if (kind === "productLine" && isDemoProductLineAlias(raw)) return raw;
  const norm = normalizeAliasKey(raw);
  if (!norm || norm === "all" || norm === "unknown") return raw;
  const h = fnv1a(String(kind || "") + ":" + norm);
  if (kind === "productLine") return encodeProductLineAlias(h);
  const prefix = opts && opts.prefix ? String(opts.prefix) : "MSH";
  const letters = ALIAS_LETTERS;
  const a = letters[h % letters.length];
  const b = letters[Math.floor(h / letters.length) % letters.length];
  const c = letters[Math.floor(h / (letters.length * letters.length)) % letters.length];
  return prefix + a + b + c;
}

export function isDemoProductLineAlias(value: string): boolean {
  return PRODUCT_LINE_ALIAS_RE.test(String(value || "").trim());
}

/** Forward alias for a warehouse product-line / price-group code. */
export function overlayProductLineAlias(code: string): string {
  const raw = String(code == null ? "" : code).trim();
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  return demoAlias("productLine", raw);
}

export function overlayProductLineAliases(values: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) out.push(overlayProductLineAlias(values[i]));
  return out;
}

export function resolveInformProductLine(query: string, candidates?: string[] | null): string {
  const key = String(query || "").trim();
  if (!key || key.toLowerCase() === "all" || key.toLowerCase() === "unknown") return key;
  const mapped = peekDecodedProductLine(key);
  if (mapped) return mapped;
  const list = Array.isArray(candidates) ? candidates : [];
  for (let i = 0; i < list.length; i++) {
    if (String(list[i]) === key) return list[i];
  }
  const lower = key.toLowerCase();
  for (let i = 0; i < list.length; i++) {
    if (String(list[i] || "").toLowerCase() === lower) return list[i];
  }
  for (let i = 0; i < list.length; i++) {
    const raw = String(list[i] || "").trim();
    if (!raw) continue;
    if (overlayProductLineAlias(raw) === key) return raw;
  }
  return key;
}

export function decodeProductLineParam(value: string, candidates?: string[] | null): string {
  const raw = String(value || "").trim();
  if (!raw) return raw;
  const parts = raw.split(",");
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    out.push(resolveInformProductLine(part, candidates));
  }
  return out.join(",");
}

export function decodeProductLineList(values: string[], candidates?: string[] | null): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const next = resolveInformProductLine(values[i], candidates);
    if (next && out.indexOf(next) < 0) out.push(next);
  }
  return out;
}

export function buildProductLineAliasMap(candidates: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (let i = 0; i < candidates.length; i++) {
    const real = String(candidates[i] || "").trim();
    if (!real) continue;
    const alias = overlayProductLineAlias(real);
    map[alias] = real;
    map[normalizeAliasKey(alias)] = real;
  }
  return map;
}

type ProductLineAliasSlot = {
  bound: boolean;
  map: Record<string, string>;
};

function emptySlot(): ProductLineAliasSlot {
  return { bound: false, map: {} };
}

type CacheFn = <T>(fn: () => T) => () => T;

function reactCache(): CacheFn | null {
  const fn = (React as { cache?: CacheFn }).cache;
  return typeof fn === "function" ? fn : null;
}

const cacheImpl = reactCache();
const cachedSlot = cacheImpl ? cacheImpl(emptySlot) : null;
let fallbackSlot = emptySlot();

function slot(): ProductLineAliasSlot {
  if (cachedSlot) {
    try {
      return cachedSlot();
    } catch {
      return fallbackSlot;
    }
  }
  return fallbackSlot;
}

export function bindProductLineAliasMap(map: Record<string, string> | null | undefined) {
  const current = slot();
  current.bound = true;
  current.map = map && typeof map === "object" ? map : {};
}

export function resetProductLineAliasMapForTests() {
  const current = slot();
  current.bound = false;
  current.map = {};
  fallbackSlot = emptySlot();
}

export function peekDecodedProductLine(alias: string): string {
  const current = slot();
  if (!current.bound) return "";
  const key = String(alias || "").trim();
  if (!key) return "";
  return current.map[key] || current.map[normalizeAliasKey(key)] || "";
}

export async function loadProductLineCandidates(companyTag?: string | null): Promise<string[]> {
  const { getSql } = await import("../db");
  const sql = getSql();
  const tag = companyTag == null ? null : companyTag;
  const [lineRows, groupRows] = await Promise.all([
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND (${tag}::text IS NULL OR TRIM(d.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND (${tag}::text IS NULL OR TRIM(d.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
  ]);
  const out: string[] = [];
  const seen: Record<string, true> = {};
  const rows = (Array.isArray(lineRows) ? lineRows : []).concat(Array.isArray(groupRows) ? groupRows : []);
  for (let i = 0; i < rows.length; i++) {
    const label = String((rows[i] && (rows[i] as { label?: unknown }).label) || "").trim();
    const k = label.toLowerCase();
    if (!label || seen[k]) continue;
    seen[k] = true;
    out.push(label);
  }
  return out;
}

function requestHasProductLineParam(request: Request): boolean {
  try {
    const params = new URL(request.url).searchParams;
    return !!(params.get("productLine") || params.get("line") || params.get("priceGroup"));
  } catch {
    return false;
  }
}

/** Bind alias→real map for this Demo request so parseYearMonth can invert. */
export async function bindDemoProductLineRequest(
  request: Request,
  companyTag?: string | null,
  demoEnabled?: boolean
) {
  if (!requestHasProductLineParam(request)) return;
  let demo = !!demoEnabled;
  if (demoEnabled == null) {
    const session = await import("./session");
    demo = await session.sessionDemoEnabled();
  }
  if (!demo) return;
  const candidates = await loadProductLineCandidates(companyTag == null ? null : companyTag);
  bindProductLineAliasMap(buildProductLineAliasMap(candidates));
}
