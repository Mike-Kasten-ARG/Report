"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import AskMikeAdminEmptyState from "./AskMikeAdminEmptyState";
import AskMikeAdminErrorState from "./AskMikeAdminErrorState";
import AskMikeAdminLoading from "./AskMikeAdminLoading";
import {
  ArCell,
  ArField,
  ArInlineError,
  ArMoney,
  ArRow,
  ArTable,
  ArRetryAction,
  arBtnPrimaryClass,
  arFormShellClass,
  arInputClass,
  arRowBtnClass,
} from "./McubedArFields";
import { McubedArFormModal } from "./McubedArModal";
import { catchArError, createArPayable, formatArHttpError, loadArPayables, voidArPayable } from "../../lib/mcubedAr/client";
import { defaultEtDateInput, formatEtDate, formatEtDateTime } from "../../lib/mcubedAr/uiDates";
import { parsePositiveUsdToCents } from "../../lib/mcubedAr/money";
import type { PayableRow } from "../../lib/mcubedAr/types";

export default function McubedArPayablesTab() {
  const [rows, setRows] = useState<PayableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorTitle, setErrorTitle] = useState("");
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState("");
  const [paidDate, setPaidDate] = useState(defaultEtDateInput);
  const [payee, setPayee] = useState("");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [voidId, setVoidId] = useState("");
  const [voidReason, setVoidReason] = useState("");

  const reload = useCallback(async function () {
    const data = await loadArPayables();
    setRows(data.rows || []);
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
      const formatted = formatArHttpError(err, "Failed to load payables");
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
          const formatted = formatArHttpError(err, "Failed to load payables");
          setErrorTitle(formatted.title);
          setError(formatted.message);
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [reload]
  );

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    const parsed = parsePositiveUsdToCents(amount);
    if (!parsed.ok) {
      setFormError(parsed.error);
      return;
    }
    if (!payee.trim()) {
      setFormError("Payee is required");
      return;
    }
    if (!paidDate) {
      setFormError("Date is required");
      return;
    }
    setPending("add");
    setFormError("");
    try {
      await createArPayable({
        paidDate: paidDate,
        payee: payee.trim(),
        amountCents: parsed.cents,
        memo: memo.trim(),
      });
      setPayee("");
      setAmount("");
      setMemo("");
      setPaidDate(defaultEtDateInput());
      await reload();
    } catch (err) {
      setFormError(catchArError(err, "Could not add payable"));
    }
    setPending("");
  }

  async function onVoid() {
    if (!voidId || pending) return;
    if (!voidReason.trim()) {
      setFormError("A void reason is required");
      return;
    }
    setPending("void");
    setFormError("");
    try {
      await voidArPayable(voidId, voidReason.trim());
      setVoidId("");
      setVoidReason("");
      await reload();
    } catch (err) {
      setFormError(catchArError(err, "Could not void payable"));
    }
    setPending("");
  }

  if (loading) return <AskMikeAdminLoading label="Loading payables" />;

  const voidTarget = rows.filter(function (row) {
    return row.id === voidId;
  })[0];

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
      {formError && !voidId ? (
        <div className="mb-4">
          <ArInlineError message={formError} />
        </div>
      ) : null}

      <form onSubmit={onAdd} className={arFormShellClass}>
        <h2 className="mb-3 text-sm font-semibold text-m-text">Add payable</h2>
        <p className="mb-3 text-xs text-m-text-muted">
          Writes the payable and a negative ledger row. Voiding later posts a reversing row.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <ArField id="ar-pay-date" label="Date">
            <input
              id="ar-pay-date"
              type="date"
              className={arInputClass}
              value={paidDate}
              required
              disabled={!!pending}
              onChange={function (e) {
                setPaidDate(e.target.value);
              }}
            />
          </ArField>
          <ArField id="ar-pay-payee" label="Payee">
            <input
              id="ar-pay-payee"
              className={arInputClass}
              value={payee}
              required
              autoComplete="off"
              disabled={!!pending}
              onChange={function (e) {
                setPayee(e.target.value);
              }}
            />
          </ArField>
          <ArField id="ar-pay-amount" label="Amount">
            <input
              id="ar-pay-amount"
              className={arInputClass}
              value={amount}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              required
              disabled={!!pending}
              onChange={function (e) {
                setAmount(e.target.value);
              }}
            />
          </ArField>
          <ArField id="ar-pay-memo" label="Memo">
            <input
              id="ar-pay-memo"
              className={arInputClass}
              value={memo}
              autoComplete="off"
              disabled={!!pending}
              onChange={function (e) {
                setMemo(e.target.value);
              }}
            />
          </ArField>
        </div>
        <button type="submit" className={arBtnPrimaryClass + " mt-4"} disabled={!!pending}>
          {pending === "add" ? "Saving…" : "Add payable"}
        </button>
      </form>

      {error ? null : <h2 className="mb-3 text-sm font-semibold text-m-text">Payables</h2>}
      {error ? null : !rows.length ? (
        <AskMikeAdminEmptyState title="No payables" body="Add a payee, amount, date, and optional memo." />
      ) : (
        <ArTable columns={["Date", "Payee", "Amount", "Memo", "Status", ""]} minWidth="52rem">
          {rows.map(function (row) {
            const voided = !!row.voidedAt;
            return (
              <ArRow key={row.id}>
                <ArCell nowrap>{formatEtDate(row.paidDate)}</ArCell>
                <ArCell>{row.payee}</ArCell>
                <ArCell>
                  <ArMoney cents={row.amountCents} />
                </ArCell>
                <ArCell>{row.memo || "—"}</ArCell>
                <ArCell>
                  {voided ? (
                    <span className="text-m-text-muted">
                      Void {row.voidedAt ? formatEtDateTime(row.voidedAt) : ""}
                      {row.voidReason ? " · " + row.voidReason : ""}
                    </span>
                  ) : (
                    <span className="text-m-text">Posted</span>
                  )}
                </ArCell>
                <ArCell nowrap>
                  <button
                    type="button"
                    className={arRowBtnClass}
                    disabled={!!pending || voided}
                    onClick={function () {
                      setFormError("");
                      setVoidReason("");
                      setVoidId(row.id);
                    }}
                  >
                    Void
                  </button>
                </ArCell>
              </ArRow>
            );
          })}
        </ArTable>
      )}

      {voidTarget ? (
        <McubedArFormModal
          title={"Void payable · " + voidTarget.payee}
          onClose={function () {
            setVoidId("");
            setVoidReason("");
            setFormError("");
          }}
          onSubmit={onVoid}
          submitLabel="Void payable"
          pending={pending === "void"}
          disabled={!voidReason.trim()}
        >
          {formError ? (
            <div className="mb-3">
              <ArInlineError message={formError} />
            </div>
          ) : null}
          <p className="mb-3 text-sm text-m-text-muted">This posts a reversing ledger row. A reason is required.</p>
          <ArField id="ar-pay-void-reason" label="Reason (required)">
            <textarea
              id="ar-pay-void-reason"
              className={arInputClass + " min-h-[5.5rem] resize-y"}
              value={voidReason}
              required
              disabled={pending === "void"}
              onChange={function (e) {
                setVoidReason(e.target.value);
              }}
            />
          </ArField>
        </McubedArFormModal>
      ) : null}
    </div>
  );
}
