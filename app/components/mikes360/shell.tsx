"use client";

import Link from "next/link";
import { compactMoney } from "../OpenOrderControls";
import { UiEmpty, UiError, UiLoading } from "../UiStates";

export function money(n: any) {
  return compactMoney(Number(n) || 0);
}

export function trendText(pct: any, vs: any) {
  if (pct == null || !Number.isFinite(Number(pct))) return undefined;
  const rounded = Number(pct);
  return (rounded >= 0 ? "+" : "") + rounded.toFixed(1) + "% vs " + vs;
}

export function fmtDate(value: any) {
  const text = String(value || "").slice(0, 10);
  return text || "—";
}

export function KpiLink({ href, children }: { href: string; children: any }) {
  return (
    <Link href={href} className="block h-full cursor-pointer" title="Open matching dashboard">
      {children}
    </Link>
  );
}

export function SliceError({ label, error }: { label: string; error?: string }) {
  if (!error) return null;
  return (
    <p className="text-xs text-red-300 mt-2">
      {label} unavailable: {error}
    </p>
  );
}

export function MiniTable({ columns, rows, empty }: { columns: any[]; rows: any[]; empty: string }) {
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
                  const raw = row[col.key];
                  const value =
                    col.format === "money"
                      ? money(raw)
                      : col.format === "date"
                        ? fmtDate(raw)
                        : col.format === "pct"
                          ? raw == null || !Number.isFinite(Number(raw))
                            ? "—"
                            : Number(raw).toFixed(1) + "%"
                          : raw == null || raw === ""
                            ? "—"
                            : raw;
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
  return <UiLoading label="Loading 360 view" />;
}

export function Mikes360Error({ title, error }: { title: string; error: string }) {
  return <UiError title={title} error={error} />;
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
