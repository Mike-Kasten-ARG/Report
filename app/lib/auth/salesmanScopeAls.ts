/**
 * Server-only request scope. Kept out of salesmanFilter.ts so client
 * bundles that import parseYearMonth / arQuery constants do not pull
 * node:async_hooks (Next/webpack UnhandledSchemeError).
 */

import { AsyncLocalStorage } from "node:async_hooks";
import {
  UNRESTRICTED_SALESMAN_SCOPE,
  setActiveSalesmanScopeReader,
  type SalesmanScope,
} from "./salesmanFilter";

const scopeAls = new AsyncLocalStorage<SalesmanScope>();

export function getActiveSalesmanScope(): SalesmanScope {
  return scopeAls.getStore() || UNRESTRICTED_SALESMAN_SCOPE;
}

export function enterSalesmanScope(scope: SalesmanScope | null | undefined) {
  scopeAls.enterWith(scope || UNRESTRICTED_SALESMAN_SCOPE);
}

export function runWithSalesmanScope<T>(scope: SalesmanScope, fn: () => T): T {
  return scopeAls.run(scope, fn);
}

setActiveSalesmanScopeReader(getActiveSalesmanScope);
