/**
 * Demo product-line codes.
 *
 * Forward alias is Coder 3 `demoAlias('productLine', code)` from ./aliases.
 * Reverse map (alias → real warehouse code) stays here so parseYearMonth and
 * 360 routes can invert inbound params. Candidate SQL lives in
 * resolveIdentityFilter.ts with the other Demo reverse-maps.
 */

import * as React from "react";
import { demoAlias, normalizeAliasKey } from "./aliases";

const PRODUCT_LINE_WORDS: Record<string, true> = {
  ALDER: true,
  BEACON: true,
  CEDAR: true,
  FLINT: true,
  GROVE: true,
  IVORY: true,
  KEEL: true,
  LUMEN: true,
  RIDGE: true,
  VALE: true,
  WILLOW: true,
  UMBER: true,
};

export function isDemoProductLineAlias(value: string): boolean {
  return !!PRODUCT_LINE_WORDS[String(value || "").trim().toUpperCase()];
}

/** Forward alias for a warehouse product-line / price-group code. */
export function overlayProductLineAlias(code: string): string {
  const raw = String(code == null ? "" : code).trim();
  if (!raw) return raw;
  if (raw.toLowerCase() === "all" || raw.toLowerCase() === "unknown") return raw;
  if (isDemoProductLineAlias(raw)) return raw;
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
