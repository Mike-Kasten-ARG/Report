/**
 * Server-only request scope. Kept out of salesmanFilter.ts so client
 * bundles that import parseYearMonth / arQuery constants do not pull
 * node:async_hooks (Next/webpack UnhandledSchemeError).
 *
 * ALS.run (runWithSalesmanScope) is the explicit opt-in for tests and
 * background jobs. enterWith is not used — it does not survive await
 * in Next App Router handlers.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import {
  UNRESTRICTED_SALESMAN_SCOPE,
  setActiveSalesmanScopeReader,
  type SalesmanScope,
} from "./salesmanFilter";
import { peekRequestSalesmanScope } from "./salesmanRequestScope";

const scopeAls = new AsyncLocalStorage<SalesmanScope>();

/**
 * 1) ALS.run store (tests / explicit job wrap)
 * 2) Request store bound by getSessionTenant / requireApiTenant
 * 3) Unrestricted — background jobs with no session
 */
export function getActiveSalesmanScope(): SalesmanScope {
  const als = scopeAls.getStore();
  if (als) return als;
  const bound = peekRequestSalesmanScope();
  if (bound) return bound;
  return UNRESTRICTED_SALESMAN_SCOPE;
}

/** Explicit wrap for tests and background jobs. Prefer this over enterWith. */
export function runWithSalesmanScope<T>(scope: SalesmanScope, fn: () => T): T {
  return scopeAls.run(scope, fn);
}

setActiveSalesmanScopeReader(getActiveSalesmanScope);
