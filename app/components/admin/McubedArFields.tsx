"use client";

import type { ReactNode } from "react";
import { formatEtDateTime } from "../../lib/mcubedAr/dates";
import { formatCentsUsd } from "../../lib/mcubedAr/money";
import type { ArEmailStatus, ArInvoiceStatus, ArSendGate } from "../../lib/mcubedAr/types";

export function ArField({
  id,
  label,
  hint,
  children,
}: {
  id?: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs uppercase tracking-wide text-m-text-muted">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-xs text-m-text-muted">{hint}</p> : null}
    </div>
  );
}

export const arInputClass =
  "ui-input w-full bg-m-dark disabled:cursor-not-allowed disabled:opacity-50";

/** Compact action/form error. Keeps tables intact (no full-page error shell). */
export function ArInlineError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p className="mt-1 max-w-md whitespace-normal text-xs leading-snug text-red-300" role="alert">
      {message}
    </p>
  );
}

export function ArStatusBadge({ status }: { status: ArInvoiceStatus | string }) {
  if (status === "paid") {
    return <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300">Paid</span>;
  }
  if (status === "void") {
    return <span className="rounded-full bg-white/5 px-2 py-0.5 text-xs font-medium text-m-text-muted">Void</span>;
  }
  if (status === "open") {
    return <span className="rounded-full bg-m-accent/15 px-2 py-0.5 text-xs font-medium text-m-accent">Open</span>;
  }
  return <span className="text-xs text-m-text-muted">{status}</span>;
}

export function ArEmailStatusLabel({
  status,
  sentAt,
  toEmail,
}: {
  status?: ArEmailStatus | null;
  sentAt?: string | null;
  toEmail?: string | null;
}) {
  if (!status) return <span className="text-m-text-muted">—</span>;
  if (status === "held") {
    return <span className="font-medium text-amber-200">Held: needs CPO approval</span>;
  }
  const label = status.charAt(0).toUpperCase() + status.slice(1);
  return (
    <span className="text-white/90">
      {label}
      {toEmail ? <span className="block text-xs text-m-text-muted">{toEmail}</span> : null}
      {sentAt && status === "sent" ? (
        <span className="block text-xs text-m-text-muted">{formatEtDateTime(sentAt)}</span>
      ) : null}
    </span>
  );
}

export function ArSendGateBadge({ gate }: { gate: ArSendGate }) {
  if (gate === "held") {
    return (
      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-200">
        Held: needs CPO approval
      </span>
    );
  }
  return <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300">Allowed</span>;
}

export function ArMoney({ cents }: { cents: number }) {
  const negative = cents < 0;
  return (
    <span className={negative ? "font-medium text-red-300" : "font-medium text-white"}>
      {formatCentsUsd(cents)}
    </span>
  );
}

export function ArTable({
  columns,
  children,
  minWidth = "40rem",
}: {
  columns: string[];
  children: ReactNode;
  minWidth?: string;
}) {
  return (
    <div className="table-scroll overflow-x-auto rounded-lg border border-m-border bg-m-card">
      <table className="w-full text-sm" style={{ minWidth: minWidth }}>
        <thead>
          <tr className="border-b border-m-border">
            {columns.map(function (col) {
              return (
                <th key={col} className="px-4 py-3 text-left font-medium text-m-text-muted">
                  {col}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function ArRow({ children }: { children: ReactNode }) {
  return <tr className="border-b border-m-border/50 hover:bg-white/[0.03]">{children}</tr>;
}

export function ArCell({
  children,
  nowrap,
  className,
}: {
  children: ReactNode;
  nowrap?: boolean;
  className?: string;
}) {
  return (
    <td
      className={
        "px-4 py-3 text-white/90" + (nowrap ? " whitespace-nowrap" : "") + (className ? " " + className : "")
      }
    >
      {children}
    </td>
  );
}
