"use client";

import { useCallback, useEffect, useState } from "react";
import AskMikeAdminEmptyState from "./AskMikeAdminEmptyState";
import AskMikeAdminErrorState from "./AskMikeAdminErrorState";
import AskMikeAdminLoading from "./AskMikeAdminLoading";
import {
  ArCell,
  ArField,
  ArInlineError,
  ArMoney,
  ArRow,
  ArRetryAction,
  ArTable,
  arBtnClass,
  arBtnPrimaryClass,
  arInputClass,
} from "./McubedArFields";
import { McubedArFormModal } from "./McubedArModal";
import {
  catchArError,
  formatArHttpError,
  loadArBalanceAudit,
  loadArLedger,
  loadArSummary,
  postArBalance,
} from "../../lib/mcubedAr/client";
import { formatEtDate, formatEtDateTime } from "../../lib/mcubedAr/uiDates";
import { formatCentsInput, formatCentsUsd, parseUsdToCents } from "../../lib/mcubedAr/money";
import type { ArSummary, BalanceAuditRow, LedgerRow } from "../../lib/mcubedAr/types";

const LEDGER_LABEL: Record<string, string> = {
  opening: "Opening",
  adjustment: "Adjustment",
  payable: "Payable",
  payable_void: "Payable void",
  invoice_paid: "Invoice paid",
  invoice_unpaid: "Undo paid",
};

export default function McubedArBankTab() {
  const [summary, setSummary] = useState<ArSummary | null>(null);
  const [audit, setAudit] = useState<BalanceAuditRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorTitle, setErrorTitle] = useState("");
  const [pending, setPending] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [newBalance, setNewBalance] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");

  const reload = useCallback(async function () {
    const [sum, aud, led] = await Promise.all([loadArSummary(), loadArBalanceAudit(), loadArLedger({ limit: 25 })]);
    setSummary(sum);
    setAudit(aud.rows || []);
    setLedger(led.rows || []);
    setNextCursor(led.nextCursor || null);
    setError("");
    setErrorTitle("");
  }, []);

  async function onRetry() {
    if (pending) return;
    setPending("retry");
    setLoading(true);
    try {
      await reload();
    } catch (err) {
      const formatted = formatArHttpError(err, "Failed to load bank");
      setErrorTitle(formatted.title);
      setError(formatted.message);
    }
    setPending("");
    setLoading(false);
  }

  useEffect(
    function () {
      reload()
        .catch(function (err: unknown) {
          const formatted = formatArHttpError(err, "Failed to load bank");
          setErrorTitle(formatted.title);
          setError(formatted.message);
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [reload]
  );

  async function loadMore() {
    if (!nextCursor || pending) return;
    setPending("more");
    setError("");
    setErrorTitle("");
    try {
      const led = await loadArLedger({ limit: 25, cursor: nextCursor });
      setLedger(function (prev) {
        return prev.concat(led.rows || []);
      });
      setNextCursor(led.nextCursor || null);
    } catch (err) {
      const formatted = formatArHttpError(err, "Failed to load ledger");
      setErrorTitle(formatted.title);
      setError(formatted.message);
    }
    setPending("");
  }

  function openEdit() {
    setFormError("");
    setNote("");
    setNewBalance(summary ? formatCentsInput(summary.balanceCents) : "");
    setEditOpen(true);
  }

  async function saveBalance() {
    const parsed = parseUsdToCents(newBalance);
    if (!parsed.ok) {
      setFormError(parsed.error);
      return;
    }
    if (!note.trim()) {
      setFormError("A note is required");
      return;
    }
    setPending("balance");
    setFormError("");
    try {
      await postArBalance({ newBalanceCents: parsed.cents, note: note.trim() });
      setEditOpen(false);
      await reload();
    } catch (err) {
      setFormError(catchArError(err, "Could not update balance"));
    }
    setPending("");
  }

  if (loading) return <AskMikeAdminLoading label="Loading bank" />;

  return (
    <div>
      {error ? (
        <div className="mb-4">
          <AskMikeAdminErrorState
            title={errorTitle || undefined}
            error={error}
            action={<ArRetryAction onRetry={onRetry} disabled={!!pending} />}
          />
        </div>
      ) : null}

      {error ? null : summary ? (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="ui-card ui-kpi-primary p-5 sm:col-span-2">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Bank balance</p>
            <p className="kpi-card-value mt-2 text-3xl font-semibold tracking-tight text-m-text">{formatCentsUsd(summary.balanceCents)}</p>
            <p className="mt-1 text-sm text-m-text-muted">As of {formatEtDate(summary.asOf)}</p>
            <button type="button" className={arBtnPrimaryClass + " mt-4"} disabled={!!pending} onClick={openEdit}>
              Edit balance
            </button>
          </div>
          <div className="ui-card p-5">
            <p className="text-xs uppercase tracking-wide text-m-text-muted">Open invoices</p>
            <p className="mt-2 text-xl font-semibold text-m-text">{summary.openInvoices.count}</p>
            <p className="mt-1 text-sm text-m-text-muted">
              <ArMoney cents={summary.openInvoices.totalCents} />
            </p>
          </div>
          <div className="ui-card p-5">
            <p className="text-xs uppercase tracking-wide text-m-text-muted">MTD paid / payables</p>
            <p className="mt-2 text-sm text-m-text">
              Paid <ArMoney cents={summary.paidMtdCents} />
            </p>
            <p className="mt-1 text-sm text-m-text">
              Payables <ArMoney cents={summary.payablesMtdCents} />
            </p>
          </div>
        </div>
      ) : null}

      {error ? null : <h2 className="mb-3 text-sm font-semibold text-m-text">Balance audit</h2>}
      {error ? null : !audit.length ? (
        <div className="mb-8">
          <AskMikeAdminEmptyState title="No balance edits yet" body="Edit balance writes an adjustment plus an audit row with a required note." />
        </div>
      ) : (
        <div className="mb-8">
          <ArTable columns={["When", "User", "Old", "New", "Delta", "Note"]}>
            {audit.map(function (row) {
              return (
                <ArRow key={row.id}>
                  <ArCell nowrap>{formatEtDateTime(row.createdAt)}</ArCell>
                  <ArCell>{row.username || "—"}</ArCell>
                  <ArCell>
                    <ArMoney cents={row.oldCents} />
                  </ArCell>
                  <ArCell>
                    <ArMoney cents={row.newCents} />
                  </ArCell>
                  <ArCell>
                    <ArMoney cents={row.deltaCents} />
                  </ArCell>
                  <ArCell>{row.note}</ArCell>
                </ArRow>
              );
            })}
          </ArTable>
        </div>
      )}

      {error ? null : <h2 className="mb-3 text-sm font-semibold text-m-text">Ledger</h2>}
      {error ? null : !ledger.length ? (
        <AskMikeAdminEmptyState title="No ledger rows" body="Opening, adjustments, payables, and invoice paid/undo rows appear here with a running balance." />
      ) : (
        <ArTable columns={["Date", "Created", "Type", "Memo", "Amount", "Running balance"]} minWidth="56rem">
          {ledger.map(function (row) {
            return (
              <ArRow key={row.id}>
                <ArCell nowrap>{formatEtDate(row.effectiveDate)}</ArCell>
                <ArCell nowrap>{formatEtDateTime(row.createdAt)}</ArCell>
                <ArCell>{LEDGER_LABEL[row.entryType] || row.entryType}</ArCell>
                <ArCell>{row.memo || "—"}</ArCell>
                <ArCell>
                  <ArMoney cents={row.amountCents} />
                </ArCell>
                <ArCell>
                  <ArMoney cents={row.runningBalanceCents} />
                </ArCell>
              </ArRow>
            );
          })}
        </ArTable>
      )}
      {error ? null : nextCursor ? (
        <button type="button" className={arBtnClass + " mt-3"} disabled={!!pending} onClick={loadMore}>
          {pending === "more" ? "Loading…" : "Load more"}
        </button>
      ) : null}

      {editOpen && summary ? (
        <McubedArFormModal
          title="Edit bank balance"
          onClose={function () {
            setEditOpen(false);
          }}
          onSubmit={saveBalance}
          submitLabel="Save balance"
          pending={pending === "balance"}
        >
          <p className="mb-4 text-sm text-m-text-muted">
            Current balance is {formatCentsUsd(summary.balanceCents)}. This writes one adjustment ledger row
            (new − current) plus an audit row.
          </p>
          {formError ? (
            <div className="mb-3">
              <ArInlineError message={formError} />
            </div>
          ) : null}
          <div className="grid gap-3">
            <ArField id="ar-new-balance" label="New balance">
              <input
                id="ar-new-balance"
                className={arInputClass}
                value={newBalance}
                inputMode="decimal"
                autoComplete="off"
                disabled={pending === "balance"}
                onChange={function (e) {
                  setNewBalance(e.target.value);
                }}
              />
            </ArField>
            <ArField id="ar-balance-note" label="Note (required)">
              <textarea
                id="ar-balance-note"
                className={arInputClass + " min-h-[5.5rem] resize-y"}
                value={note}
                required
                disabled={pending === "balance"}
                onChange={function (e) {
                  setNote(e.target.value);
                }}
              />
            </ArField>
          </div>
        </McubedArFormModal>
      ) : null}
    </div>
  );
}
