"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import AskMikeAdminEmptyState from "./AskMikeAdminEmptyState";
import AskMikeAdminErrorState from "./AskMikeAdminErrorState";
import AskMikeAdminLoading from "./AskMikeAdminLoading";
import {
  ArCell,
  ArEmailStatusLabel,
  ArField,
  ArInlineError,
  ArMoney,
  ArRow,
  ArRetryAction,
  ArStatusBadge,
  ArTable,
  ArTruncate,
  arBtnClass,
  arBtnPrimaryClass,
  arFormShellClass,
  arInputClass,
  arRowBtnClass,
} from "./McubedArFields";
import McubedArModal, { McubedArFormModal } from "./McubedArModal";
import {
  arInvoicePdfUrl,
  catchArError,
  createArManualInvoice,
  formatArHttpError,
  loadArInvoices,
  markArInvoicePaid,
  canSendArInvoice,
  isArResendConfirmError,
  sendArInvoice,
  undoArInvoicePaid,
  voidArInvoice,
} from "../../lib/mcubedAr/client";
import {
  arOffListSendCopy,
  arSendModalAfterSend,
  isArRecipientOffList,
} from "../../lib/mcubedAr/emailCopy";
import { defaultEtDateInput, formatEtDate } from "../../lib/mcubedAr/uiDates";
import { parsePositiveUsdToCents } from "../../lib/mcubedAr/money";
import type { ArTenantRow, InvoiceRow, InvoiceSource, InvoiceStatus } from "../../lib/mcubedAr/types";

/** Hide extra columns below xl; stacked fields live in the Number/Amount cells instead. */
const AR_INV_NUMBER_COL = "xl:w-[7.75rem]";
const AR_INV_CUSTOMER_COL = "hidden min-w-0 xl:table-cell";
const AR_INV_AMOUNT_COL = "w-[5.5rem]";
const AR_INV_DATE_COL = "hidden w-[7.25rem] xl:table-cell";
const AR_INV_STATUS_COL = "hidden w-[4.5rem] xl:table-cell";
const AR_INV_EMAIL_COL = "min-w-0 xl:w-[12rem]";
const AR_INV_ACTIONS_COL = "w-[6.75rem] xl:w-[16.5rem]";

export default function McubedArInvoicesTab({ tenants }: { tenants: ArTenantRow[] }) {
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorTitle, setErrorTitle] = useState("");
  const [formError, setFormError] = useState("");
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState("");
  const [status, setStatus] = useState<InvoiceStatus | "">("");
  const [source, setSource] = useState<InvoiceSource | "">("");
  const [customerQ, setCustomerQ] = useState("");

  const [tenantId, setTenantId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [externalInvNo, setExternalInvNo] = useState("");
  const [amount, setAmount] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(defaultEtDateInput);

  const [paidId, setPaidId] = useState("");
  const [paidDate, setPaidDate] = useState(defaultEtDateInput);
  const [voidId, setVoidId] = useState("");
  const [voidReason, setVoidReason] = useState("");
  const [sendId, setSendId] = useState("");
  const [sendHeldMessage, setSendHeldMessage] = useState("");

  const reload = useCallback(
    async function () {
      const data = await loadArInvoices({
        status: status,
        source: source,
        customer: customerQ.trim(),
      });
      setRows(data.rows || []);
      setError("");
      setErrorTitle("");
    },
    [status, source, customerQ]
  );

  async function onRetry() {
    if (pending) return;
    setPending("retry");
    setLoading(true);
    try {
      await reload();
    } catch (err) {
      const formatted = formatArHttpError(err, "Failed to load invoices");
      setErrorTitle(formatted.title);
      setError(formatted.message);
    }
    setPending("");
    setLoading(false);
  }

  useEffect(
    function () {
      setLoading(true);
      reload()
        .catch(function (err: unknown) {
          const formatted = formatArHttpError(err, "Failed to load invoices");
          setErrorTitle(formatted.title);
          setError(formatted.message);
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [reload]
  );

  function tenantNameById(id: string): string {
    for (let i = 0; i < tenants.length; i++) {
      if (tenants[i].id === id) return tenants[i].name;
    }
    return "";
  }

  function onTenantChange(id: string) {
    setTenantId(id);
    if (id) {
      const name = tenantNameById(id);
      if (name) setCustomerName(name);
    }
  }

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    const parsed = parsePositiveUsdToCents(amount);
    if (!parsed.ok) {
      setFormError(parsed.error);
      return;
    }
    const name = customerName.trim();
    if (!name) {
      setFormError("Choose a tenant or enter a customer name");
      return;
    }
    if (!externalInvNo.trim()) {
      setFormError("External invoice number is required");
      return;
    }
    setPending("add");
    setFormError("");
    try {
      await createArManualInvoice({
        tenantId: tenantId || undefined,
        customerName: name,
        externalInvNo: externalInvNo.trim(),
        amountCents: parsed.cents,
        invoiceDate: invoiceDate,
      });
      setExternalInvNo("");
      setAmount("");
      setInvoiceDate(defaultEtDateInput());
      await reload();
    } catch (err) {
      setFormError(catchArError(err, "Could not record invoice"));
    }
    setPending("");
  }

  const paidTarget = rows.filter(function (row) {
    return row.id === paidId;
  })[0];
  const voidTarget = rows.filter(function (row) {
    return row.id === voidId;
  })[0];
  const sendTarget = rows.filter(function (row) {
    return row.id === sendId;
  })[0];

  async function onMarkPaid() {
    if (!paidId || pending) return;
    setPending("paid");
    setFormError("");
    try {
      await markArInvoicePaid(paidId, paidDate);
      setPaidId("");
      await reload();
    } catch (err) {
      setFormError(catchArError(err, "Could not mark paid"));
    }
    setPending("");
  }

  async function onUndo(id: string) {
    if (pending) return;
    setPending("undo:" + id);
    setRowErrors(function (prev) {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      await undoArInvoicePaid(id);
      await reload();
    } catch (err) {
      const message = catchArError(err, "Could not undo paid");
      setRowErrors(function (prev) {
        const next = { ...prev };
        next[id] = message;
        return next;
      });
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
      await voidArInvoice(voidId, voidReason.trim());
      setVoidId("");
      setVoidReason("");
      await reload();
    } catch (err) {
      setFormError(catchArError(err, "Could not void invoice"));
    }
    setPending("");
  }

  async function onSend() {
    if (!sendId || pending) return;
    setPending("send");
    setFormError("");
    setSendHeldMessage("");
    try {
      const result = await sendArInvoice(sendId, { confirm: true });
      await reload();
      const after = arSendModalAfterSend(result.email, sendTarget ? sendTarget.status : null);
      if (after.stayOpen) {
        setSendHeldMessage(after.heldMessage);
      } else {
        setSendId("");
        setSendHeldMessage("");
      }
    } catch (err) {
      if (isArResendConfirmError(err)) {
        setFormError(
          "This invoice failed to send before. Confirm resend — Resend idempotency keys expire after 24 hours."
        );
      } else {
        setFormError(catchArError(err, "Could not send email"));
      }
    }
    setPending("");
  }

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

      <form onSubmit={onAdd} className={arFormShellClass}>
        <h2 className="mb-2 text-sm font-semibold text-m-text">Record a manual invoice</h2>
        <div className="mb-4 rounded-lg border border-m-accent/40 bg-m-accent/10 p-3 text-sm text-m-text">
          This records the invoice only. Manual invoices never email. Use{" "}
          <span className="font-semibold">Send email</span> on a template invoice when a recipient is on file.
        </div>
        {formError && !paidId && !voidId && !sendId ? (
          <div className="mb-3">
            <ArInlineError message={formError} />
          </div>
        ) : null}
        <div className="grid gap-3 md:grid-cols-2">
          <ArField id="ar-inv-tenant" label="Tenant (optional)">
            <select
              id="ar-inv-tenant"
              className={arInputClass}
              value={tenantId}
              disabled={!!pending}
              onChange={function (e) {
                onTenantChange(e.target.value);
              }}
            >
              <option value="">Free-text customer</option>
              {tenants.map(function (t) {
                return (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                );
              })}
            </select>
          </ArField>
          <ArField id="ar-inv-customer" label="Customer">
            <input
              id="ar-inv-customer"
              className={arInputClass}
              value={customerName}
              autoComplete="off"
              placeholder="Required if no tenant"
              disabled={!!pending}
              onChange={function (e) {
                setCustomerName(e.target.value);
              }}
            />
          </ArField>
          <ArField id="ar-inv-no" label="External Inv #">
            <input
              id="ar-inv-no"
              className={arInputClass}
              value={externalInvNo}
              autoComplete="off"
              required
              disabled={!!pending}
              onChange={function (e) {
                setExternalInvNo(e.target.value);
              }}
            />
          </ArField>
          <ArField id="ar-inv-amount" label="Amount">
            <input
              id="ar-inv-amount"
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
          <ArField id="ar-inv-date" label="Invoice date">
            <input
              id="ar-inv-date"
              type="date"
              className={arInputClass}
              value={invoiceDate}
              required
              disabled={!!pending}
              onChange={function (e) {
                setInvoiceDate(e.target.value);
              }}
            />
          </ArField>
        </div>
        <button type="submit" className={arBtnPrimaryClass + " mt-4"} disabled={!!pending}>
          {pending === "add" ? "Saving…" : "Record invoice"}
        </button>
      </form>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <ArField id="ar-inv-filter-status" label="Status">
          <select
            id="ar-inv-filter-status"
            className={arInputClass + " w-auto min-w-[9rem]"}
            value={status}
            disabled={!!pending}
            onChange={function (e) {
              setStatus(e.target.value as InvoiceStatus | "");
            }}
          >
            <option value="">All</option>
            <option value="open">Open</option>
            <option value="paid">Paid</option>
            <option value="void">Void</option>
          </select>
        </ArField>
        <ArField id="ar-inv-filter-source" label="Source">
          <select
            id="ar-inv-filter-source"
            className={arInputClass + " w-auto min-w-[9rem]"}
            value={source}
            disabled={!!pending}
            onChange={function (e) {
              setSource(e.target.value as InvoiceSource | "");
            }}
          >
            <option value="">All</option>
            <option value="manual">Manual</option>
            <option value="template">Template</option>
          </select>
        </ArField>
        <ArField id="ar-inv-filter-customer" label="Customer">
          <input
            id="ar-inv-filter-customer"
            className={arInputClass + " min-w-[12rem]"}
            value={customerQ}
            autoComplete="off"
            placeholder="Filter by name"
            disabled={!!pending}
            onChange={function (e) {
              setCustomerQ(e.target.value);
            }}
          />
        </ArField>
      </div>

      {error ? null : loading ? <AskMikeAdminLoading label="Loading invoices" /> : null}
      {error || loading ? null : !rows.length ? (
        <AskMikeAdminEmptyState title="No invoices" body="Record a manual invoice, or wait for a template run to create an MCBI number." />
      ) : null}
      {error || loading ? null : rows.length ? (
        <ArTable
          fit
          columns={[
            { label: "Number", className: AR_INV_NUMBER_COL },
            { label: "Customer", className: AR_INV_CUSTOMER_COL },
            { label: "Amount", className: AR_INV_AMOUNT_COL },
            { label: "Date", className: AR_INV_DATE_COL },
            { label: "Status", className: AR_INV_STATUS_COL },
            { label: "Email", className: AR_INV_EMAIL_COL },
            { label: "", className: AR_INV_ACTIONS_COL },
          ]}
        >
          {rows.map(function (row) {
            const period =
              row.periodStart && row.periodEnd
                ? formatEtDate(row.periodStart) + " – " + formatEtDate(row.periodEnd)
                : "";
            const busy = !!pending;
            return (
              <ArRow key={row.id}>
                <ArCell compact>
                  <span className="whitespace-nowrap font-medium text-m-text">{row.displayNumber || "—"}</span>
                  <span
                    className="mt-0.5 block min-w-0 break-words text-xs font-medium leading-snug text-m-text xl:hidden"
                    title={row.customerName}
                  >
                    {row.customerName}
                  </span>
                  <span className="mt-0.5 block xl:hidden">
                    <ArStatusBadge status={row.status} />
                    {row.paidDate ? (
                      <span className="mt-0.5 block text-[11px] text-m-text-muted">{formatEtDate(row.paidDate)}</span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-xs text-m-text-muted">
                    {row.source === "template" ? "Template" : "Manual"}
                  </span>
                </ArCell>
                <ArCell compact className={AR_INV_CUSTOMER_COL}>
                  <ArTruncate text={row.customerName} className="font-medium text-m-text" />
                </ArCell>
                <ArCell compact className={AR_INV_AMOUNT_COL}>
                  <ArMoney cents={row.amountCents} />
                  <span className="mt-0.5 block whitespace-nowrap text-[11px] text-m-text-muted xl:hidden">
                    {formatEtDate(row.invoiceDate)}
                  </span>
                </ArCell>
                <ArCell compact className={AR_INV_DATE_COL}>
                  <span className="whitespace-nowrap">{formatEtDate(row.invoiceDate)}</span>
                  {period ? (
                    <span className="mt-0.5 block text-[11px] leading-snug text-m-text-muted" title={period}>
                      {period}
                    </span>
                  ) : null}
                </ArCell>
                <ArCell compact className={AR_INV_STATUS_COL}>
                  <ArStatusBadge status={row.status} />
                  {row.paidDate ? (
                    <span className="mt-0.5 block text-[11px] text-m-text-muted">{formatEtDate(row.paidDate)}</span>
                  ) : null}
                </ArCell>
                <ArCell compact className={AR_INV_EMAIL_COL}>
                  <ArEmailStatusLabel
                    status={row.email ? row.email.status : null}
                    sentAt={row.email ? row.email.sentAt : null}
                    toEmail={row.email ? row.email.toEmail : null}
                    deliveryStatus={row.email ? row.email.deliveryStatus : null}
                    error={row.email ? row.email.error : null}
                    sendGate={row.email ? row.email.sendGate : null}
                    invoiceStatus={row.status}
                  />
                </ArCell>
                <ArCell compact className={AR_INV_ACTIONS_COL}>
                  <div className="flex flex-col items-start gap-1">
                    <div className="flex flex-col items-start gap-1 xl:flex-row xl:flex-nowrap xl:items-center">
                      {row.status === "open" ? (
                        <button
                          type="button"
                          className={arRowBtnClass}
                          disabled={busy}
                          onClick={function () {
                            setFormError("");
                            setPaidDate(defaultEtDateInput());
                            setPaidId(row.id);
                          }}
                        >
                          Mark paid
                        </button>
                      ) : null}
                      {row.status === "paid" ? (
                        <button
                          type="button"
                          className={arRowBtnClass}
                          disabled={busy}
                          onClick={function () {
                            onUndo(row.id);
                          }}
                        >
                          {pending === "undo:" + row.id ? "Working…" : "Undo paid"}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={arRowBtnClass}
                        disabled={busy || row.status === "paid" || row.status === "void"}
                        title={row.status === "paid" ? "Un-pay first" : undefined}
                        onClick={function () {
                          setFormError("");
                          setVoidReason("");
                          setVoidId(row.id);
                        }}
                      >
                        Void
                      </button>
                      {canSendArInvoice(row) ? (
                        <button
                          type="button"
                          className={arRowBtnClass + " order-first xl:order-none"}
                          disabled={busy}
                          onClick={function () {
                            setFormError("");
                            setSendHeldMessage("");
                            setSendId(row.id);
                          }}
                        >
                          Send email
                        </button>
                      ) : null}
                      <a
                        className={arRowBtnClass}
                        href={arInvoicePdfUrl(row.id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        PDF
                      </a>
                    </div>
                    {rowErrors[row.id] ? <ArInlineError message={rowErrors[row.id]} /> : null}
                  </div>
                </ArCell>
              </ArRow>
            );
          })}
        </ArTable>
      ) : null}

      {paidTarget ? (
        <McubedArFormModal
          title={"Mark paid · " + paidTarget.displayNumber}
          onClose={function () {
            setPaidId("");
            setFormError("");
          }}
          onSubmit={onMarkPaid}
          submitLabel="Mark paid"
          pending={pending === "paid"}
        >
          {formError ? (
            <div className="mb-3">
              <ArInlineError message={formError} />
            </div>
          ) : null}
          <ArField id="ar-inv-paid-date" label="Paid date" hint="Defaults to today in America/New_York.">
            <input
              id="ar-inv-paid-date"
              type="date"
              className={arInputClass}
              value={paidDate}
              required
              disabled={pending === "paid"}
              onChange={function (e) {
                setPaidDate(e.target.value);
              }}
            />
          </ArField>
        </McubedArFormModal>
      ) : null}

      {voidTarget ? (
        <McubedArFormModal
          title={"Void invoice · " + voidTarget.displayNumber}
          onClose={function () {
            setVoidId("");
            setVoidReason("");
            setFormError("");
          }}
          onSubmit={onVoid}
          submitLabel="Void invoice"
          pending={pending === "void"}
          disabled={!voidReason.trim()}
        >
          {formError ? (
            <div className="mb-3">
              <ArInlineError message={formError} />
            </div>
          ) : null}
          <p className="mb-3 text-sm text-m-text-muted">Voiding an open invoice has no ledger impact. A reason is required.</p>
          <ArField id="ar-inv-void-reason" label="Reason (required)">
            <textarea
              id="ar-inv-void-reason"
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

      {sendTarget && canSendArInvoice(sendTarget) ? (
        <McubedArModal
          title={"Send email · " + sendTarget.displayNumber}
          hideHeaderClose={!!sendHeldMessage}
          onClose={function () {
            if (pending !== "send") {
              setSendId("");
              setFormError("");
              setSendHeldMessage("");
            }
          }}
          footer={
            sendHeldMessage ? (
              <button
                type="button"
                className={arBtnPrimaryClass}
                onClick={function () {
                  setSendId("");
                  setFormError("");
                  setSendHeldMessage("");
                }}
              >
                Close
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={arBtnClass}
                  disabled={pending === "send"}
                  onClick={function () {
                    setSendId("");
                    setFormError("");
                    setSendHeldMessage("");
                  }}
                >
                  Cancel
                </button>
                <button type="button" className={arBtnPrimaryClass} disabled={pending === "send"} onClick={onSend}>
                  {pending === "send" ? "Sending…" : "Send email"}
                </button>
              </>
            )
          }
        >
          {formError ? (
            <div className="mb-3">
              <ArInlineError message={formError} />
            </div>
          ) : null}
          {sendHeldMessage ? (
            <p className="text-sm text-m-text">{sendHeldMessage}</p>
          ) : isArRecipientOffList(sendTarget.email) ? (
            <p className="text-sm text-m-text">
              {arOffListSendCopy(sendTarget.email && sendTarget.email.toEmail)}
            </p>
          ) : (
            <>
              <p className="text-sm text-m-text">
                Email this invoice to {sendTarget.email && sendTarget.email.toEmail ? sendTarget.email.toEmail : "the recipient"}?
              </p>
              {sendTarget.email && sendTarget.email.status === "failed" ? (
                <p className="mt-3 text-sm text-m-text-muted">The last send failed. Sending again will retry it.</p>
              ) : null}
            </>
          )}
        </McubedArModal>
      ) : null}
    </div>
  );
}
