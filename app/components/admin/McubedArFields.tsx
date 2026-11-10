"use client";

import type { ReactNode } from "react";
import {
  AR_HELD_LABEL,
  AR_HELD_OFF_LIST,
  arHeldTitle,
  arSentDeliveryLabel,
} from "../../lib/mcubedAr/emailCopy";
import { formatEtDateTime } from "../../lib/mcubedAr/uiDates";
import { formatCentsUsd } from "../../lib/mcubedAr/money";
import type { EmailDeliveryStatus, EmailSendStatus, InvoiceStatus, SendGate } from "../../lib/mcubedAr/types";

export { AR_HELD_LABEL, AR_HELD_OFF_LIST };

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
  "ui-input w-full bg-m-dark text-m-text disabled:cursor-not-allowed disabled:opacity-50";

export const arFormShellClass = "card-shell mb-8 p-4 sm:p-5";

/** Match sibling admin disabled styling without changing shared `.ui-btn`. */
export const arBtnClass = "ui-btn disabled:cursor-not-allowed disabled:opacity-50";
export const arBtnPrimaryClass = "ui-btn-primary disabled:cursor-not-allowed disabled:opacity-50";
export const arRowBtnClass =
  "ui-btn shrink-0 px-1.5 py-1 text-xs min-h-8 disabled:cursor-not-allowed disabled:opacity-50";

export function ArRetryAction({ onRetry, disabled }: { onRetry: () => void; disabled?: boolean }) {
  return (
    <button type="button" className={arBtnClass} disabled={disabled} onClick={onRetry}>
      Retry
    </button>
  );
}

/** Compact action/form error. Keeps tables intact (no full-page error shell). */
export function ArInlineError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p className="mt-1 max-w-md whitespace-normal text-xs leading-snug text-alert-critical" role="alert">
      {message}
    </p>
  );
}

export function ArStatusBadge({ status }: { status: InvoiceStatus | string }) {
  if (status === "paid") {
    return <span className="rounded-full bg-green-500/15 px-2 py-0.5 text-xs font-medium text-green-300">Paid</span>;
  }
  if (status === "void") {
    return (
      <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-medium text-alert-critical ring-1 ring-inset ring-red-500/40">
        Void
      </span>
    );
  }
  if (status === "open") {
    return <span className="rounded-full bg-m-accent/15 px-2 py-0.5 text-xs font-medium text-m-accent">Open</span>;
  }
  return <span className="text-xs text-m-text-muted">{status}</span>;
}

export function ArTruncate({ text, className }: { text: string; className?: string }) {
  if (!text) return <span className="text-m-text-muted">—</span>;
  return (
    <span className={"block min-w-0 truncate" + (className ? " " + className : "")} title={text}>
      {text}
    </span>
  );
}

function ArEmailAddress({ toEmail }: { toEmail?: string | null }) {
  if (!toEmail) return null;
  return (
    <span className="mt-0.5 block break-all text-xs leading-snug text-m-text-muted" title={toEmail}>
      {toEmail}
    </span>
  );
}

export function ArEmailStatusLabel({
  status,
  sentAt,
  toEmail,
  deliveryStatus,
  error,
  sendGate,
  invoiceStatus,
}: {
  status?: EmailSendStatus | null;
  sentAt?: string | null;
  toEmail?: string | null;
  deliveryStatus?: EmailDeliveryStatus | string | null;
  error?: string | null;
  sendGate?: SendGate | string | null;
  invoiceStatus?: InvoiceStatus | string | null;
}) {
  if (!status) return <span className="text-m-text-muted">—</span>;
  if (status === "held") {
    const title = arHeldTitle({
      error: error,
      invoiceStatus: invoiceStatus,
      sendGate: sendGate,
      emailStatus: status,
    });
    return (
      <span className="text-m-text">
        <span className="whitespace-nowrap font-medium text-forecast" title={title}>
          {AR_HELD_LABEL}
        </span>
        <ArEmailAddress toEmail={toEmail} />
      </span>
    );
  }
  const sentDelivery = status === "sent" ? arSentDeliveryLabel(deliveryStatus) : null;
  const label = sentDelivery ? sentDelivery.text : status.charAt(0).toUpperCase() + status.slice(1);
  return (
    <span className="text-m-text">
      <span className={sentDelivery && sentDelivery.warn ? "whitespace-nowrap font-medium text-alert-critical" : "text-m-text"}>
        {label}
      </span>
      <ArEmailAddress toEmail={toEmail} />
      {sentAt && status === "sent" ? (
        <span className="block text-xs text-m-text-muted">{formatEtDateTime(sentAt)}</span>
      ) : null}
    </span>
  );
}

export function ArSendGateBadge({ gate }: { gate: SendGate }) {
  if (gate === "held") {
    return (
      <span
        className="inline-block whitespace-nowrap rounded-full bg-m-accent-2/15 px-2 py-0.5 text-xs font-medium text-forecast"
        title={AR_HELD_OFF_LIST}
      >
        {AR_HELD_LABEL}
      </span>
    );
  }
  return <span className="rounded-full bg-green-500/15 px-2 py-0.5 text-xs font-medium text-green-300">Allowed</span>;
}

export function ArMoney({ cents }: { cents: number }) {
  const negative = cents < 0;
  return (
    <span className={negative ? "font-medium text-alert-critical" : "font-medium text-m-text"}>
      {formatCentsUsd(cents)}
    </span>
  );
}

export type ArTableColumn = string | { label: string; className?: string };

export function ArTable({
  columns,
  children,
  minWidth = "40rem",
  fit,
}: {
  columns: ArTableColumn[];
  children: ReactNode;
  minWidth?: string;
  /** Fill the admin content column (~1100px at 1440) with no sideways scroll. */
  fit?: boolean;
}) {
  const pad = fit ? "px-2.5 py-2 overflow-hidden" : "px-4 py-3";
  return (
    <section className="card-shell overflow-hidden">
      <div className={fit ? "overflow-hidden" : "table-scroll overflow-x-auto"}>
        <table
          className={fit ? "w-full table-fixed text-sm" : "w-full text-sm"}
          style={fit ? undefined : { minWidth: minWidth }}
        >
          <thead>
            <tr className="border-b border-m-border text-left text-xs uppercase tracking-wide text-m-text-muted">
              {columns.map(function (col, i) {
                const label = typeof col === "string" ? col : col.label;
                const extra = typeof col === "string" ? "" : col.className ? " " + col.className : "";
                return (
                  <th key={label ? label : "col-" + i} className={pad + " font-medium" + extra}>
                    {label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </section>
  );
}

export function ArRow({ children }: { children: ReactNode }) {
  return <tr className="border-b border-m-border/50 last:border-0 hover:bg-white/[0.03]">{children}</tr>;
}

export function ArCell({
  children,
  nowrap,
  compact,
  className,
}: {
  children: ReactNode;
  nowrap?: boolean;
  compact?: boolean;
  className?: string;
}) {
  return (
    <td
      className={
        (compact ? "px-2.5 py-2" : "px-4 py-3") +
        " text-m-text" +
        (nowrap ? " whitespace-nowrap" : "") +
        (className ? " " + className : "")
      }
    >
      {children}
    </td>
  );
}
