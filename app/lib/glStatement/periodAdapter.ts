/**
 * Period adapter for statement UI + saved layouts.
 *
 * Coder 1 owns the period foundation: month/fiscal selector, GL/period data
 * layer, and shared typed contracts (path TBD; they will ping). Until those
 * land, statement pages consume the existing `parseGlQuery` / `loadGlPeriods`
 * path through this module.
 *
 * Do not add a second period selector or GL period loader in Statement
 * Builder. Swap the implementations here when Coder 1's contracts land.
 *
 * Coder 2 owns statement columns / variance (CM, YTD, PY, budget). Do not
 * fork column defs in the builder — reuse `statementExportColumns`.
 *
 * Coder 5 owns the one-click P&L+BS+CF PDF package (`loadStatementPackage`).
 * That loader already applies this customer's active layouts. Do not add a
 * second package export here.
 */

export { loadGlPeriods, parseGlQuery } from "../glLib";
