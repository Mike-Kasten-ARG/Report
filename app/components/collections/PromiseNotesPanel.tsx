"use client";

import { useCallback, useEffect, useState } from "react";
import CollectionsCreateTaskForm from "../CollectionsCreateTaskForm";
import { noteTypeLabel, parseNoteType, type CollectionNoteType } from "../../lib/collections/noteModel";
import { promiseStatusLabel } from "../../lib/collections/ptpWorkflow";
import type { CollectionException, CollectionNote, CollectionPromise } from "../../lib/collections/types";
import { formatDateTimeET } from "../../lib/format/datetime";
import { formatMoneyExact } from "../../lib/format/display";
import ExceptionsPanel from "./ExceptionsPanel";
import { apiUiErrorText } from "../../lib/http/publicErrorMessage";

export type PromiseNotesInvoice = {
  invoiceNum: string;
  balance?: number;
};

type CustomerContext = {
  customerId: string;
  promises: CollectionPromise[];
  notes: CollectionNote[];
  brokenPromises: CollectionPromise[];
  pauseChase: boolean;
  setupNote?: string | null;
  capabilities?: { promisedAt?: boolean; paidAmount?: boolean };
  exceptions?: CollectionException[];
  exceptionSetupNote?: string | null;
  excludeFromAging?: boolean;
};

function invoiceLabel(row: { invoiceNum?: string | null; invoiceIds?: string[] }) {
  const ids = Array.isArray(row.invoiceIds) && row.invoiceIds.length ? row.invoiceIds : row.invoiceNum ? [row.invoiceNum] : [];
  return ids.join(", ");
}

function compactMoney(n: number) {
  return formatMoneyExact(n, "signed", "$0.00");
}

function fmtStamp(value: string) {
  return formatDateTimeET(value);
}

function promiseLinkLabel(row: CollectionPromise) {
  const due = row.promisedAt || row.followUpAt;
  return compactMoney(row.remainingAmount != null ? row.remainingAmount : row.amount) + " promised " + formatDateTimeET(due) + (row.broken ? " · broken" : "");
}

function notePromiseLabel(note: CollectionNote, promises: CollectionPromise[]) {
  if (!note.promiseId) return "";
  for (let i = 0; i < promises.length; i++) {
    if (promises[i].id === note.promiseId) return promiseLinkLabel(promises[i]);
  }
  return "Linked PTP";
}

async function readJson(res: Response) {
  return res.json().catch(function () {
    return null;
  });
}

/**
 * Inner content for CollectionCustomerDrawer
 * (`data-collections-slot="promise-to-pay"` children).
 * Promised date (promisedAt) is separate from next follow-up (followUpAt).
 * Calendar / Task List still consume followUpAt only.
 */
export default function PromiseNotesPanel({
  customerId,
  customerName,
  invoices,
  defaultNoteType,
}: {
  customerId: string;
  customerName: string;
  invoices?: PromiseNotesInvoice[];
  defaultNoteType?: CollectionNoteType;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [data, setData] = useState<CustomerContext | null>(null);
  const [noteBody, setNoteBody] = useState("");
  const [noteInvoice, setNoteInvoice] = useState("");
  const [noteType, setNoteType] = useState<CollectionNoteType>(parseNoteType(defaultNoteType));
  const [notePromiseId, setNotePromiseId] = useState("");
  const [historyType, setHistoryType] = useState<"all" | CollectionNoteType>("all");
  const [amount, setAmount] = useState("");
  const [promisedAt, setPromisedAt] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  const [promiseInvoices, setPromiseInvoices] = useState<string[]>([]);
  const [partialById, setPartialById] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"note" | "promise" | string | null>(null);

  const load = useCallback(
    function () {
      if (!customerId) return;
      let cancelled = false;
      setLoading(true);
      setError(null);
      fetch("/api/collections/context?customerId=" + encodeURIComponent(customerId), { cache: "no-store" })
        .then(async function (res) {
          const payload = await readJson(res);
          if (cancelled) return;
          if (!res.ok) {
            setError(apiUiErrorText((payload && payload.error) || "Failed to load customer context", res.status));
            setData(null);
            setLoading(false);
            return;
          }
          setData({
            customerId: payload.customerId || customerId,
            setupNote: payload.setupNote || null,
            capabilities: payload.capabilities || {},
            promises: Array.isArray(payload.promises) ? payload.promises : [],
            notes: (Array.isArray(payload.notes) ? payload.notes : []).map(function (row: CollectionNote) {
              return {
                ...row,
                noteType: parseNoteType(row && row.noteType),
                invoiceIds: Array.isArray(row && row.invoiceIds)
                  ? row.invoiceIds
                  : row && row.invoiceNum
                    ? [row.invoiceNum]
                    : [],
                promiseId: row && row.promiseId ? row.promiseId : null,
              };
            }),
            brokenPromises: Array.isArray(payload.brokenPromises) ? payload.brokenPromises : [],
            pauseChase: payload.pauseChase === true,
            exceptions: Array.isArray(payload.exceptions) ? payload.exceptions : [],
            exceptionSetupNote: payload.exceptionSetupNote || null,
            excludeFromAging: payload.excludeFromAging === true,
          });
          setLoading(false);
        })
        .catch(function (e) {
          if (cancelled) return;
          setError(apiUiErrorText(e, 0));
          setLoading(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [customerId]
  );

  useEffect(
    function () {
      setNoteBody("");
      setNoteInvoice("");
      setNoteType(parseNoteType(defaultNoteType));
      setNotePromiseId("");
      setHistoryType(defaultNoteType ? parseNoteType(defaultNoteType) : "all");
      setAmount("");
      setPromisedAt("");
      setFollowUpAt("");
      setPromiseInvoices([]);
      setPartialById({});
      setFlash(null);
      return load();
    },
    [load, defaultNoteType]
  );

  const invoiceOptions = invoices || [];
  const broken = data ? data.brokenPromises : [];
  const promises = data ? data.promises : [];
  const notes = data ? data.notes : [];

  async function addNote() {
    setBusy("note");
    setError(null);
    setFlash(null);
    const res = await fetch("/api/collections/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customerId,
        customerName: customerName,
        invoiceNum: noteInvoice || null,
        invoiceIds: noteInvoice ? [noteInvoice] : [],
        noteType: noteType,
        promiseId: notePromiseId || null,
        body: noteBody,
      }),
    });
    const payload = await readJson(res);
    setBusy(null);
    if (!res.ok) {
      setError(apiUiErrorText((payload && payload.error) || "Could not add note", res.status));
      return;
    }
    setNoteBody("");
    setNotePromiseId("");
    setFlash(noteTypeLabel(parseNoteType((payload && payload.note && payload.note.noteType) || noteType)) + " saved.");
    load();
  }

  async function logPromise() {
    setBusy("promise");
    setError(null);
    setFlash(null);
    let inferred = 0;
    for (let i = 0; i < invoiceOptions.length; i++) {
      if (promiseInvoices.indexOf(invoiceOptions[i].invoiceNum) >= 0 && invoiceOptions[i].balance != null) {
        inferred += Number(invoiceOptions[i].balance) || 0;
      }
    }
    const res = await fetch("/api/collections/promises", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customerId,
        customerName: customerName,
        invoiceIds: promiseInvoices,
        invoiceNum: promiseInvoices[0] || null,
        amount: amount === "" ? inferred : amount,
        promisedAt: promisedAt,
        followUpAt: followUpAt,
      }),
    });
    const payload = await readJson(res);
    setBusy(null);
    if (!res.ok) {
      setError(apiUiErrorText((payload && payload.error) || "Could not log promise", res.status));
      return;
    }
    setAmount("");
    setPromisedAt("");
    setFollowUpAt("");
    setPromiseInvoices([]);
    setFlash("Promise logged.");
    load();
  }

  async function setPromiseStatus(id: string, status: string) {
    setBusy(id + ":" + status);
    setError(null);
    const res = await fetch("/api/collections/promises/" + encodeURIComponent(id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: status }),
    });
    const payload = await readJson(res);
    setBusy(null);
    if (!res.ok) {
      setError(apiUiErrorText((payload && payload.error) || "Could not update promise", res.status));
      return;
    }
    load();
  }

  async function createException(body: Record<string, unknown>): Promise<boolean> {
    setBusy("exception");
    setError(null);
    setFlash(null);
    const res = await fetch("/api/collections/exceptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await readJson(res);
    setBusy(null);
    if (!res.ok) {
      setError(apiUiErrorText((payload && payload.error) || "Could not save exception", res.status));
      return false;
    }
    setFlash("Exception saved.");
    load();
    return true;
  }

  async function updateException(id: string, body: Record<string, unknown>) {
    setBusy(id + ":exception");
    setError(null);
    const res = await fetch("/api/collections/exceptions/" + encodeURIComponent(id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await readJson(res);
    setBusy(null);
    if (!res.ok) {
      setError(apiUiErrorText((payload && payload.error) || "Could not update exception", res.status));
      return;
    }
    setFlash("Exception updated.");
    load();
  }

  async function recordPartial(id: string) {
    const payment = partialById[id];
    setBusy(id + ":partial");
    setError(null);
    const res = await fetch("/api/collections/promises/" + encodeURIComponent(id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payment: payment }),
    });
    const payload = await readJson(res);
    setBusy(null);
    if (!res.ok) {
      setError(apiUiErrorText((payload && payload.error) || "Could not record partial payment", res.status));
      return;
    }
    setPartialById(function (prev) {
      return { ...prev, [id]: "" };
    });
    setFlash("Partial payment recorded.");
    load();
  }

  return (
    <div className="space-y-5">
      {error ? (
        <div className="ui-error" role="alert">
          <p className="text-sm text-red-200">{error}</p>
        </div>
      ) : null}
      {flash ? <p className="text-sm text-green-300">{flash}</p> : null}
      {data && data.setupNote ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">
          {data.setupNote}
        </p>
      ) : null}
      {data && data.pauseChase ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">
          Chase paused — this account has a pending promise-to-pay.
        </p>
      ) : null}
      {data && data.excludeFromAging ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">
          Open exception — do not treat this account as a normal late payment.
        </p>
      ) : null}
      {loading && !data ? <p className="text-sm text-m-text-muted">Loading notes and promises…</p> : null}

      <section className="ui-card space-y-3 p-4">
        <h3 className="text-sm font-semibold text-white">Create a task</h3>
        <p className="text-xs leading-relaxed text-m-text-muted">
          Follow-up date places this customer on the Task List calendar. Promise-to-pay has its own promised date
          plus a separate next follow-up.
        </p>
        <CollectionsCreateTaskForm customerId={customerId} customerName={customerName} compact />
      </section>

      {broken.length ? (
        <section className="rounded-xl border border-red-500/40 bg-red-950/25 p-4">
          <p className="text-[11px] uppercase tracking-wide text-red-300">Broken promises</p>
          <ul className="mt-3 space-y-2">
            {broken.map(function (row) {
              return (
                <li key={row.id} className="text-sm text-white">
                  <span className="font-medium">{compactMoney(row.amount)}</span>
                  <span className="text-m-text-muted"> promised {row.promisedAt || row.followUpAt}</span>
                  {invoiceLabel(row) ? <span className="text-m-text-muted"> · {invoiceLabel(row)}</span> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <p className="text-sm text-m-text-muted">No broken promises on this account.</p>
      )}

      <ExceptionsPanel
        customerId={customerId}
        customerName={customerName}
        invoices={invoiceOptions}
        exceptions={data && Array.isArray(data.exceptions) ? data.exceptions : []}
        setupNote={data ? data.exceptionSetupNote : null}
        busy={busy}
        onCreate={createException}
        onUpdate={updateException}
      />

      <section className="ui-card space-y-3 p-4">
        <h3 className="text-sm font-semibold text-white">Add promise note or call log</h3>
        <fieldset>
          <legend className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Type</legend>
          <div className="inline-flex rounded-lg border border-m-border p-0.5" role="radiogroup" aria-label="Note type">
            <button
              type="button"
              role="radio"
              aria-checked={noteType === "call_log"}
              className={"min-h-11 rounded-md px-3 text-sm " + (noteType === "call_log" ? "bg-m-dark text-white" : "text-m-text-muted hover:text-white")}
              onClick={function () {
                setNoteType("call_log");
              }}
            >
              Call log
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={noteType === "promise_note"}
              className={"min-h-11 rounded-md px-3 text-sm " + (noteType === "promise_note" ? "bg-m-dark text-white" : "text-m-text-muted hover:text-white")}
              onClick={function () {
                setNoteType("promise_note");
              }}
            >
              Promise note
            </button>
          </div>
        </fieldset>
        {invoiceOptions.length ? (
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Invoice (optional)</span>
            <select className="ui-input" value={noteInvoice} onChange={function (event) { setNoteInvoice(event.target.value); }}>
              <option value="">Account</option>
              {invoiceOptions.map(function (invoice) {
                return (
                  <option key={invoice.invoiceNum} value={invoice.invoiceNum}>
                    {invoice.invoiceNum}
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
              value={noteInvoice}
              onChange={function (event) {
                setNoteInvoice(event.target.value);
              }}
              placeholder="Invoice #"
            />
          </label>
        )}
        {promises.length ? (
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Linked PTP (optional)</span>
            <select className="ui-input" value={notePromiseId} onChange={function (event) { setNotePromiseId(event.target.value); }}>
              <option value="">None</option>
              {promises.map(function (row) {
                return (
                  <option key={row.id} value={row.id}>
                    {promiseLinkLabel(row)}
                  </option>
                );
              })}
            </select>
          </label>
        ) : null}
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">
            {noteType === "promise_note" ? "Promise note" : "Call log"}
          </span>
          <textarea
            className="ui-input min-h-[6rem] py-2"
            value={noteBody}
            onChange={function (event) {
              setNoteBody(event.target.value);
            }}
            placeholder={noteType === "promise_note" ? "Customer will wire Friday if we fax the statement…" : "Spoke with AP, left voicemail, next step…"}
          />
        </label>
        <button type="button" className="ui-btn-primary" disabled={busy === "note" || !noteBody.trim()} onClick={addNote}>
          {busy === "note" ? "Saving…" : noteType === "promise_note" ? "Save promise note" : "Save call log"}
        </button>
      </section>

      <section className="ui-card space-y-3 p-4">
        <h3 className="text-sm font-semibold text-white">Log promise-to-pay</h3>
        {invoiceOptions.length ? (
          <fieldset className="space-y-2">
            <legend className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Invoices (optional)</legend>
            {invoiceOptions.map(function (invoice) {
              const checked = promiseInvoices.indexOf(invoice.invoiceNum) >= 0;
              return (
                <label key={invoice.invoiceNum} className="flex items-center gap-2 text-sm text-white">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={function () {
                      setPromiseInvoices(function (prev) {
                        if (prev.indexOf(invoice.invoiceNum) >= 0) {
                          const next: string[] = [];
                          for (let i = 0; i < prev.length; i++) {
                            if (prev[i] !== invoice.invoiceNum) next.push(prev[i]);
                          }
                          return next;
                        }
                        return prev.concat(invoice.invoiceNum);
                      });
                      if (!checked && invoice.balance != null && amount === "") {
                        setAmount(String(invoice.balance));
                      }
                    }}
                  />
                  <span>
                    {invoice.invoiceNum}
                    {invoice.balance != null ? " · " + compactMoney(invoice.balance) : ""}
                  </span>
                </label>
              );
            })}
          </fieldset>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Promised amount</span>
            <input
              className="ui-input"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={function (event) {
                setAmount(event.target.value);
              }}
              placeholder="0.00"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Promised date</span>
            <input
              className="ui-input"
              type="date"
              value={promisedAt}
              onChange={function (event) {
                setPromisedAt(event.target.value);
              }}
            />
          </label>
        </div>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Next follow-up date</span>
          <input
            className="ui-input"
            type="date"
            value={followUpAt}
            onChange={function (event) {
              setFollowUpAt(event.target.value);
            }}
          />
          <span className="mt-1 block text-xs text-m-text-muted">
            Separate from the promised date. This is the Task List calendar date.
          </span>
        </label>
        <button
          type="button"
          className="ui-btn-primary"
          disabled={busy === "promise" || !promisedAt || !followUpAt || amount === ""}
          onClick={logPromise}
        >
          {busy === "promise" ? "Saving…" : "Log promise"}
        </button>
      </section>

      <section>
        <h3 className="mb-2 text-[11px] uppercase tracking-wide text-m-text-muted">Promises</h3>
        {promises.length === 0 ? (
          <p className="text-sm text-m-text-muted">No promises logged for this customer yet. Add amount, promised date, and next follow-up above.</p>
        ) : (
          <ul className="space-y-2">
            {promises.map(function (row) {
              const remaining = row.remainingAmount != null ? row.remainingAmount : row.amount;
              const paid = row.paidAmount || 0;
              const canAct = row.status === "open" || row.status === "broken" || row.broken;
              const canPartial = canAct && remaining > 0 && !(data && data.capabilities && data.capabilities.paidAmount === false);
              return (
                <li key={row.id} className="ui-card p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-white">{compactMoney(row.amount)}</p>
                      <p className="mt-0.5 text-xs text-m-text-muted">
                        Promised {row.promisedAt || row.followUpAt}
                        {" · next follow-up "}
                        {row.followUpAt}
                        {invoiceLabel(row) ? " · " + invoiceLabel(row) : ""}
                        {row.pauseChase ? " · chase paused" : ""}
                      </p>
                      <p className="mt-0.5 text-xs text-m-text-muted">
                        Paid {compactMoney(paid)} · remaining {compactMoney(remaining)}
                      </p>
                    </div>
                    <span className={"text-xs font-semibold " + (row.broken ? "text-red-300" : row.status === "kept" ? "text-green-300" : "text-m-text-muted")}>
                      {promiseStatusLabel(row.status, row.broken)}
                    </span>
                  </div>
                  {canAct ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="ui-btn px-2 text-xs"
                        disabled={!!busy}
                        onClick={function () {
                          setPromiseStatus(row.id, "kept");
                        }}
                      >
                        Mark kept
                      </button>
                      {!row.broken ? (
                        <button
                          type="button"
                          className="ui-btn px-2 text-xs"
                          disabled={!!busy}
                          onClick={function () {
                            setPromiseStatus(row.id, "broken");
                          }}
                        >
                          Mark broken
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="ui-btn px-2 text-xs"
                        disabled={!!busy}
                        onClick={function () {
                          setPromiseStatus(row.id, "cancelled");
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : null}
                  {canPartial ? (
                    <div className="mt-3 flex flex-wrap items-end gap-2">
                      <label className="block min-w-[8rem] flex-1">
                        <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Partial payment</span>
                        <input
                          className="ui-input"
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={partialById[row.id] || ""}
                          onChange={function (event) {
                            const value = event.target.value;
                            setPartialById(function (prev) {
                              return { ...prev, [row.id]: value };
                            });
                          }}
                          placeholder="0.00"
                        />
                      </label>
                      <button
                        type="button"
                        className="ui-btn-primary px-3 text-xs"
                        disabled={!!busy || !(partialById[row.id] || "").trim()}
                        onClick={function () {
                          recordPartial(row.id);
                        }}
                      >
                        {busy === row.id + ":partial" ? "Saving…" : "Record partial"}
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[11px] uppercase tracking-wide text-m-text-muted">History · notes and status changes</h3>
          <div className="inline-flex rounded-lg border border-m-border p-0.5" role="tablist" aria-label="Note history filter">
            {(["all", "call_log", "promise_note", "exception_note"] as const).map(function (id) {
              const selected = historyType === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={"min-h-9 rounded-md px-2 text-xs " + (selected ? "bg-m-card text-white" : "text-m-text-muted hover:text-white")}
                  onClick={function () {
                    setHistoryType(id);
                  }}
                >
                  {id === "all" ? "All" : noteTypeLabel(id)}
                </button>
              );
            })}
          </div>
        </div>
        {notes.filter(function (row) {
          return historyType === "all" || row.noteType === historyType;
        }).length === 0 ? (
          <p className="text-sm text-m-text-muted">
            {historyType === "promise_note"
              ? "No promise notes yet."
              : historyType === "call_log"
                ? "No call logs yet."
                : historyType === "exception_note"
                  ? "No exception history yet."
                  : "No notes yet."}
          </p>
        ) : (
          <ul className="space-y-2">
            {notes
              .filter(function (row) {
                return historyType === "all" || row.noteType === historyType;
              })
              .map(function (row) {
                const ptp = notePromiseLabel(row, promises);
                const invoices = invoiceLabel(row);
                return (
                  <li key={row.id} className="ui-card p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="inline-flex min-h-6 items-center rounded-full border border-m-border bg-m-dark px-2 text-[11px] font-medium text-white">
                        {noteTypeLabel(row.noteType)}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-white">{row.body}</p>
                    <p className="mt-2 text-xs text-m-text-muted">
                      {fmtStamp(row.createdAt)}
                      {row.createdBy ? " · " + row.createdBy : ""}
                      {invoices ? " · " + invoices : ""}
                      {ptp ? " · " + ptp : ""}
                    </p>
                  </li>
                );
              })}
          </ul>
        )}
      </section>
    </div>
  );
}
