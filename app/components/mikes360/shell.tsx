"use client";

import Link from "next/link";
import { formatDate, formatMoneyCompact, formatPct, pickDisplayDate } from "../../lib/format/display";
import { displayText } from "../../lib/format/quality";
import {
  ChartSkeleton,
  DataTimestamp,
  DashPageSkeleton,
  KpiSkeletonGrid,
  LoadStatus,
  TableSkeleton,
} from "../DashLoadStates";
import { UiEmpty, UiError } from "../UiStates";
import PickOneTenantNotice from "../PickOneTenantNotice";
import { PUBLIC_UI_ERROR_MESSAGE } from "../../lib/http/publicErrorMessage";
import { isPickOneTenantError } from "../../lib/tenantScopeConstants";

export function money(n: any) {
  return formatMoneyCompact(n);
}

export function trendText(pct: any, vs: any) {
  const n = Number(pct);
  if (pct == null || !Number.isFinite(n)) return undefined;
  return (n > 0 ? "+" : "") + formatPct(n, { alreadyPercent: true, digits: 1 }) + " vs " + vs;
}

export function fmtDate(value: any) {
  return formatDate(value);
}

function weeks(value: unknown) {
  if (value == null || value === "") return displayText(value, { keepUnknown: true });
  const n = Number(value);
  if (!Number.isFinite(n)) return displayText(value, { keepUnknown: true });
  return n.toFixed(1);
}

export function KpiLink({ href, children }: { href: string; children: any }) {
  return (
    <Link href={href} className="block h-full cursor-pointer" title="Open matching dashboard">
      {children}
    </Link>
  );
}

export function SliceError({ label, error }: { label: string; error?: string }) {
  if (!error || isPickOneTenantError(error)) return null;
  return (
    <p className="text-xs text-red-300 mt-2">
      {label} unavailable. {PUBLIC_UI_ERROR_MESSAGE}
    </p>
  );
}

export function MiniTable({
  columns,
  rows,
  empty,
  filling,
}: {
  columns: any[];
  rows: any[];
  empty: string;
  filling?: boolean;
}) {
  if (filling && (!rows || !rows.length)) {
    return <TableSkeleton rows={4} />;
  }
  if (!rows || !rows.length) {
    return <UiEmpty>{empty}</UiEmpty>;
  }
  return (
    <div className="overflow-x-auto table-scroll">
      <table className="w-full text-sm min-w-[32rem]">
        <thead>
          <tr className="border-b border-m-border">
            {columns.map(function (col: any) {
              return (
                <th
                  key={col.key}
                  className="px-3 py-2 text-left text-[11px] uppercase tracking-wide text-m-text-muted font-medium"
                >
                  {col.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map(function (row: any, idx: number) {
            return (
              <tr key={idx} className="border-b border-m-border/60">
                {columns.map(function (col: any) {
                  const raw = col.format === "date" ? pickDisplayDate(row, col.key) : row[col.key];
                  const value =
                    col.format === "money"
                      ? money(row[col.key])
                      : col.format === "date"
                        ? fmtDate(raw)
                        : col.format === "pct"
                          ? formatPct(raw, { alreadyPercent: true, digits: 1 })
                          : col.format === "weeks"
                            ? weeks(raw)
                            : displayText(raw, { keepUnknown: true });
                  return (
                    <td key={col.key} className="px-3 py-2 text-white/90 whitespace-nowrap">
                      {col.href && raw ? (
                        <Link href={typeof col.href === "function" ? col.href(row) : col.href} className="text-m-accent hover:text-white">
                          {value}
                        </Link>
                      ) : (
                        value
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Mikes360Loading() {
  return <DashPageSkeleton kpis={4} charts={1} tables={1} />;
}

export function Mikes360Trust({
  asOf,
  cachedAt,
  fetchedAt,
  fromCache,
  loading,
  filling,
}: {
  asOf?: string | null;
  cachedAt?: string | null;
  fetchedAt?: string | null;
  fromCache?: boolean;
  loading?: boolean;
  filling?: boolean;
}) {
  return (
    <>
      <DataTimestamp
        asOf={asOf}
        calculatedAt={fromCache ? null : fetchedAt}
        cachedAt={fromCache ? cachedAt : null}
        refreshing={!!(fromCache && (loading || filling))}
        extra="These totals come from the dashboards you already use."
      />
      <LoadStatus
        loading={!!loading}
        filling={!!filling}
        fromCache={fromCache}
        personality={
          filling
            ? fromCache
              ? "Cached 360 is up — filling charts and tables…"
              : "Reading the books… KPIs first."
            : loading
              ? "Reading the books… KPIs first."
              : undefined
        }
      />
    </>
  );
}

export function Mikes360SliceGate({
  ready,
  filling,
  kind,
  children,
}: {
  ready: boolean;
  filling?: boolean;
  kind: "chart" | "table" | "kpis";
  children: any;
}) {
  if (!ready && filling) {
    if (kind === "chart") return <ChartSkeleton />;
    if (kind === "kpis") return <KpiSkeletonGrid count={4} />;
    return <TableSkeleton rows={4} />;
  }
  return children;
}

export function Mikes360PickOneTenant() {
  return (
    <PickOneTenantNotice testId="mikes360-pick-one-tenant" />
  );
}

export function Mikes360Error({ title, error }: { title: string; error: string }) {
  if (isPickOneTenantError(error)) return <Mikes360PickOneTenant />;
  return <UiError title={title} error={error} />;
}

export function Mikes360Retry({
  label,
  error,
  onRetry,
}: {
  label?: string;
  error?: string | null;
  onRetry: () => void;
}) {
  if (isPickOneTenantError(error)) return <Mikes360PickOneTenant />;
  return (
    <div className="rounded-lg border border-red-400/40 bg-red-500/10 p-4" role="alert" data-testid="mikes360-retry">
      <p className="text-sm font-medium text-red-200">Couldn&apos;t load{label ? " " + label : ""} — Retry</p>
      {error ? <p className="text-xs text-m-text-muted mt-1">{PUBLIC_UI_ERROR_MESSAGE}</p> : null}
      <button type="button" className="ui-btn mt-3 text-xs" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

export function Mikes360Header({
  title,
  blurb,
  filterLine,
  action,
}: {
  title: string;
  blurb: string;
  filterLine: string;
  action?: any;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end justify-between gap-3 mb-2">
      <div>
        <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold">Mike&apos;s 360 Data</p>
        <h1 className="text-2xl font-semibold tracking-tight text-white mt-1">{title}</h1>
        <p className="text-sm text-m-text-muted mt-1.5 max-w-3xl leading-relaxed">{blurb}</p>
        <p className="text-xs text-m-text-muted mt-1">{filterLine}</p>
      </div>
      {action}
    </div>
  );
}

export function Mikes360Identity({
  title,
  subtitle,
  note,
  links,
}: {
  title: string;
  subtitle: string;
  note?: string;
  links: { href: string; label: string }[];
}) {
  return (
    <div className="bg-m-card rounded-xl border border-m-border p-5 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold">Identity</p>
          <h2 className="text-xl font-semibold tracking-tight text-white mt-1">{title}</h2>
          {subtitle ? <p className="text-sm text-m-text-muted mt-1.5 leading-relaxed">{subtitle}</p> : null}
          {note ? <p className="text-xs text-m-text-muted mt-1">{note}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {links.map(function (link) {
            return (
              <Link
                key={link.href + link.label}
                href={link.href || "#"}
                className="ui-btn text-xs text-m-text-muted hover:text-white"
              >
                {link.label}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
