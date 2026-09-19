"use client";

import type { ReactNode } from "react";

/**
 * Shared statement page chrome for P&L, Balance Sheet, Cash Flow, Mapping, and Builder.
 *
 * Coder 4 — Consolidated + branch statements:
 * Put company-vs-branch filters and the filter summary in `filterSlot`.
 * Do not replace this chrome, the statement table, or layout save/load.
 * Layouts stay tenant/customer-scoped and filter-agnostic. This slot is the
 * extension point (`data-testid="statement-filter-slot"`).
 */
export default function StatementChrome({
  kicker = "GL Dashboard",
  title,
  subtitle,
  badge,
  actions,
  filterSlot,
  children,
}: {
  kicker?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  filterSlot?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div data-testid="statement-chrome">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <div>
          {kicker ? <p className="card-shell-kicker mb-1">{kicker}</p> : null}
          <h1 className="text-2xl font-bold text-white">{title}</h1>
          {subtitle ? <p className="text-sm text-commentary mt-1">{subtitle}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {badge}
          {actions}
        </div>
      </div>
      <div data-testid="statement-filter-slot">{filterSlot}</div>
      {children}
    </div>
  );
}
