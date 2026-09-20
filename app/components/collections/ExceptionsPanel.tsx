"use client";

import { useState } from "react";
import {
  EXCEPTION_STATUSES,
  EXCEPTION_TYPES,
  exceptionStatusLabel,
  exceptionTypeLabel,
  type ExceptionStatus,
  type ExceptionType,
} from "../../lib/collections/exceptionModel";
import type { CollectionException } from "../../lib/collections/types";
import { formatMoneyExact } from "../../lib/format/display";

export type ExceptionInvoiceOption = {
  invoiceNum: string;
  balance?: number;
};

function invoiceLabel(row: { invoiceNum?: string | null; invoiceIds?: string[] }) {
  const ids = Array.isArray(row.invoiceIds) && row.invoiceIds.length ? row.invoiceIds : row.invoiceNum ? [row.invoiceNum] : [];
  return ids.join(", ");
}

function compactMoney(n: number) {
  return formatMoneyExact(n, "signed", "$0.00");
}

function statusClass(status: string) {
  if (status === "resolved") return "text-green-300";
  if (status === "cancelled") return "text-m-text-muted";
  if (status === "in_review") return "text-sky-300";
  return "text-amber-200";
}

export default function ExceptionsPanel({
  customerId,
  customerName,
  invoices,
  exceptions,
  setupNote,
  busy,
  onCreate,
  onUpdate,
}: {
  customerId: string;
  customerName: string;
  invoices?: ExceptionInvoiceOption[];
  exceptions: CollectionException[];
  setupNote?: string | null;
  busy: string | null;
  onCreate: (body: Record<string, unknown>) => Promise<boolean | void>;
  onUpdate: (id: string, body: Record<string, unknown>) => Promise<void>;
}) {
  const [exceptionType, setExceptionType] = useState<ExceptionType>("invoice_dispute");
  const [status, setStatus] = useState<ExceptionStatus>("open");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [amount, setAmount] = useState("");
  const [invoiceNum, setInvoiceNum] = useState("");

  const invoiceOptions = invoices || [];
  const open = [];
  for (let i = 0; i < exceptions.length; i++) {
    if (exceptions[i].excludeFromAging) open.push(exceptions[i]);
  }

  async function save() {
    const ok = await onCreate({
      customerId: customerId,
      customerName: customerName,
      exceptionType: exceptionType,
      status: status,
      reason: reason,
      notes: notes,
      amount: amount === "" ? null : amount,
      invoiceNum: invoiceNum || null,
      invoiceIds: invoiceNum ? [invoiceNum] : [],
    });
    if (ok === false) return;
    setReason("");
    setNotes("");
    setAmount("");
    setInvoiceNum("");
    setStatus("open");
  }

  return (
    <div className="space-y-4">
      {setupNote ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">{setupNote}</p>
      ) : null}
      {open.length ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">
          {open.length === 1
            ? "1 open exception — not treated as normal late payment against the eligible invoice population."
            : open.length + " open exceptions — not treated as normal late payment against the eligible invoice population."}
        </p>
      ) : null}

      <section className="ui-card space-y-3 p-4">
        <h3 className="text-sm font-semibold text-white">Mark a dispute or exception</h3>
        <p className="text-xs leading-relaxed text-m-text-muted">
          Use this for disputes, short pays, unapplied cash, missing PODs, pricing, tax, or account holds — not a normal late
          payment.
        </p>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Type</span>
          <select
            className="ui-input"
            value={exceptionType}
            onChange={function (event) {
              setExceptionType(event.target.value as ExceptionType);
            }}
          >
            {EXCEPTION_TYPES.map(function (id) {
              return (
                <option key={id} value={id}>
                  {exceptionTypeLabel(id)}
                </option>
              );
            })}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Status</span>
          <select
            className="ui-input"
            value={status}
            onChange={function (event) {
              setStatus(event.target.value as ExceptionStatus);
            }}
          >
            {EXCEPTION_STATUSES.map(function (id) {
              return (
                <option key={id} value={id}>
                  {exceptionStatusLabel(id)}
                </option>
              );
            })}
          </select>
        </label>
        {invoiceOptions.length ? (
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Invoice (optional)</span>
            <select className="ui-input" value={invoiceNum} onChange={function (event) { setInvoiceNum(event.target.value); }}>
              <option value="">Whole account</option>
              {invoiceOptions.map(function (invoice) {
                return (
                  <option key={invoice.invoiceNum} value={invoice.invoiceNum}>
                    {invoice.invoiceNum}
                    {invoice.balance != null ? " · " + compactMoney(invoice.balance) : ""}
                  </option>
                );
              })}
            </select>
          </label>
        ) : (
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Invoice (optional)</span>
            <input
              className="ui-input"
              value={invoiceNum}
              onChange={function (event) {
                setInvoiceNum(event.target.value);
              }}
              placeholder="Invoice #"
            />
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Reason</span>
          <textarea
            className="ui-input min-h-[4.5rem] py-2"
            value={reason}
            onChange={function (event) {
              setReason(event.target.value);
            }}
            placeholder="Customer disputes freight on INV-1044, waiting on credit…"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Notes (optional)</span>
          <textarea
            className="ui-input min-h-[3.5rem] py-2"
            value={notes}
            onChange={function (event) {
              setNotes(event.target.value);
            }}
            placeholder="Who owns the follow-up, ticket #, documents requested…"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Amount (optional)</span>
          <input
            className="ui-input"
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={function (event) {
              setAmount(event.target.value);
            }}
            placeholder="Short pay or unapplied cash"
          />
        </label>
        <button type="button" className="ui-btn-primary" disabled={busy === "exception" || !reason.trim()} onClick={save}>
          {busy === "exception" ? "Saving…" : "Save exception"}
        </button>
      </section>

      <section>
        <h3 className="mb-2 text-[11px] uppercase tracking-wide text-m-text-muted">Exceptions on this account</h3>
        {exceptions.length === 0 ? (
          <p className="text-sm text-m-text-muted">
            No disputes or exceptions on this account. Mark one so chase does not treat it as a normal late payment.
          </p>
        ) : (
          <ul className="space-y-2">
            {exceptions.map(function (row) {
              const canAct = row.status === "open" || row.status === "in_review";
              return (
                <li key={row.id} className="ui-card p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-white">{exceptionTypeLabel(row.exceptionType)}</p>
                      <p className="mt-0.5 text-xs text-m-text-muted">
                        {invoiceLabel(row) ? invoiceLabel(row) : "Account"}
                        {row.amount != null ? " · " + compactMoney(row.amount) : ""}
                        {row.excludeFromAging ? " · exclude from aging / chase" : ""}
                      </p>
                    </div>
                    <span className={"text-xs font-semibold " + statusClass(row.status)}>{exceptionStatusLabel(row.status)}</span>
                  </div>
                  {row.reason ? <p className="mt-2 whitespace-pre-wrap text-sm text-white">{row.reason}</p> : null}
                  {row.notes ? <p className="mt-1 whitespace-pre-wrap text-xs text-m-text-muted">{row.notes}</p> : null}
                  {canAct ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {row.status !== "in_review" ? (
                        <button
                          type="button"
                          className="ui-btn px-2 text-xs"
                          disabled={!!busy}
                          onClick={function () {
                            onUpdate(row.id, { status: "in_review" });
                          }}
                        >
                          In review
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="ui-btn px-2 text-xs"
                        disabled={!!busy}
                        onClick={function () {
                          onUpdate(row.id, { status: "resolved" });
                        }}
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        className="ui-btn px-2 text-xs"
                        disabled={!!busy}
                        onClick={function () {
                          onUpdate(row.id, { status: "cancelled" });
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2">
                      <button
                        type="button"
                        className="ui-btn px-2 text-xs"
                        disabled={!!busy}
                        onClick={function () {
                          onUpdate(row.id, { status: "open" });
                        }}
                      >
                        Reopen
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
