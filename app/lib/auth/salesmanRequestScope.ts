/**
 * Per-request salesman scope. Bound from getSessionTenant / requireApiTenant.
 * Next App Router exposes React.cache() on the server (survives await).
 * Node tests / non-server React builds fall back to a resettable slot.
 * Do not use ALS enterWith — it does not propagate back to the route handler.
 */

import * as React from "react";
import {
  FAIL_CLOSED_SALESMAN_SCOPE,
  UNRESTRICTED_SALESMAN_SCOPE,
  type SalesmanScope,
} from "./salesmanFilter";

export type RequestSalesmanScopeSlot = {
  bound: boolean;
  hasSession: boolean;
  scope: SalesmanScope | null;
};

function emptySlot(): RequestSalesmanScopeSlot {
  return { bound: false, hasSession: false, scope: null };
}

type CacheFn = <T>(fn: () => T) => () => T;

function reactCache(): CacheFn | null {
  const fn = (React as { cache?: CacheFn }).cache;
  return typeof fn === "function" ? fn : null;
}

const cacheImpl = reactCache();
const cachedSlot = cacheImpl ? cacheImpl(emptySlot) : null;
let fallbackSlot = emptySlot();

function slot(): RequestSalesmanScopeSlot {
  if (cachedSlot) {
    try {
      return cachedSlot();
    } catch {
      return fallbackSlot;
    }
  }
  return fallbackSlot;
}

export function bindRequestSalesmanScope(opts: { hasSession: boolean; scope: SalesmanScope }) {
  const current = slot();
  current.bound = true;
  current.hasSession = !!opts.hasSession;
  current.scope = opts.scope;
}

/** Bound request scope, or undefined when nothing was bound (background / tests). */
export function peekRequestSalesmanScope(): SalesmanScope | undefined {
  const current = slot();
  if (!current.bound) return undefined;
  if (current.hasSession) return current.scope || FAIL_CLOSED_SALESMAN_SCOPE;
  return current.scope || UNRESTRICTED_SALESMAN_SCOPE;
}

export function resetRequestSalesmanScopeForTests() {
  const current = slot();
  current.bound = false;
  current.hasSession = false;
  current.scope = null;
  fallbackSlot = emptySlot();
}
