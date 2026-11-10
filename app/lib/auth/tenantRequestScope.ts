/**
 * Per-request TenantScope. Bound from the Ask route (and any caller that
 * already resolved scope) so inner GET handlers reuse the identical object
 * instead of re-resolving from JWT / URL.
 *
 * Next App Router exposes React.cache() on the server (survives await).
 * Node tests / non-server React builds fall back to a resettable slot.
 * Do not use ALS enterWith — it does not propagate back to the route handler.
 */

import * as React from "react";
import type { SessionTenant } from "./sessionTenant";
import { ALL_TENANTS_SELECTION, TENANT_REQUEST_PARAM_KEYS } from "../tenantScopeConstants";

type BoundTenantScope = {
  mode: "combined" | "single";
  primary: { id: string; tag: string; name: string };
  tenantTags: string[];
};

export type RequestTenantScopeSlot = {
  bound: boolean;
  scope: BoundTenantScope | null;
  tenant: SessionTenant | null;
};

function emptySlot(): RequestTenantScopeSlot {
  return { bound: false, scope: null, tenant: null };
}

type CacheFn = <T>(fn: () => T) => () => T;

function reactCache(): CacheFn | null {
  const fn = (React as { cache?: CacheFn }).cache;
  return typeof fn === "function" ? fn : null;
}

const cacheImpl = reactCache();
const cachedSlot = cacheImpl ? cacheImpl(emptySlot) : null;
let fallbackSlot = emptySlot();

function slot(): RequestTenantScopeSlot {
  if (cachedSlot) {
    try {
      return cachedSlot();
    } catch {
      return fallbackSlot;
    }
  }
  return fallbackSlot;
}

export function bindRequestTenantScope(opts: { scope: BoundTenantScope; tenant: SessionTenant | null }) {
  const current = slot();
  current.bound = true;
  current.scope = opts.scope;
  current.tenant = opts.tenant;
}

/** Bound request scope, or undefined when nothing was bound (background / tests). */
export function peekRequestTenantScope(): { scope: BoundTenantScope; tenant: SessionTenant | null } | undefined {
  const current = slot();
  if (!current.bound || !current.scope) return undefined;
  return { scope: current.scope, tenant: current.tenant };
}

/** Ask tools call GET handlers with this host so they reuse the gated object. */
export const ASK_INNER_REQUEST_HOST = "ask.local";

function requestedInnerTenant(req: Request): string {
  try {
    const search = new URL(req.url).searchParams;
    for (let i = 0; i < TENANT_REQUEST_PARAM_KEYS.length; i++) {
      const raw = String(search.get(TENANT_REQUEST_PARAM_KEYS[i]) || "").trim();
      if (raw && raw.toLowerCase() !== ALL_TENANTS_SELECTION) return raw;
    }
  } catch {
    /* ignore */
  }
  return "";
}

function boundScopeMatchesRequest(scope: BoundTenantScope, req: Request): boolean {
  const requested = requestedInnerTenant(req);
  if (!requested) return true;
  const token = requested.toLowerCase();
  if (scope.mode === "combined") return false;
  if (scope.primary) {
    if (String(scope.primary.tag || "").toLowerCase() === token) return true;
    if (String(scope.primary.id || "").toLowerCase() === token) return true;
  }
  const tags = scope.tenantTags || [];
  for (let i = 0; i < tags.length; i++) {
    if (String(tags[i] || "").toLowerCase() === token) return true;
  }
  return false;
}

export function peekBoundTenantScopeForRequest(
  req: Request
): { scope: BoundTenantScope; tenant: SessionTenant | null } | undefined {
  const peeked = peekRequestTenantScope();
  if (!peeked) return undefined;
  try {
    if (new URL(req.url).hostname !== ASK_INNER_REQUEST_HOST) return undefined;
  } catch {
    return undefined;
  }
  if (!boundScopeMatchesRequest(peeked.scope, req)) return undefined;
  return peeked;
}

export function resetRequestTenantScopeForTests() {
  const current = slot();
  current.bound = false;
  current.scope = null;
  current.tenant = null;
  fallbackSlot = emptySlot();
}
