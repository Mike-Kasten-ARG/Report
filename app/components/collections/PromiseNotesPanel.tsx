"use client";

import { useCallback, useEffect, useState } from "react";
import CollectionsCreateTaskForm from "../CollectionsCreateTaskForm";
import { noteTypeLabel, parseNoteType, type CollectionNoteType } from "../../lib/collections/noteModel";
import type { CollectionNote, CollectionPromise } from "../../lib/collections/types";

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
};

function invoiceLabel(row: { invoiceNum?: string | null; invoiceIds?: string[] }) {
  const ids = Array.isArray(row.invoiceIds) && row.invoiceIds.length ? row.invoiceIds : row.invoiceNum ? [row.invoiceNum] : [];
  return ids.join(", ");
}

function compactMoney(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  return sign + "$" + abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtStamp(value: string) {
  const raw = String(value || "");
  if (!raw) return "—";
  const date = raw.slice(0, 10);
  const time = raw.length >= 16 ? raw.slice(11, 16) : "";
  return time ? date + " " + time : date;
}

function statusLabel(status: string, broken: boolean) {
  if (broken || status === "broken") return "Broken";
  if (status === "kept") return "Kept";
  if (status === "cancelled") return "Cancelled";
  return "Open";
}

function promiseLinkLabel(row: CollectionPromise) {
  return compactMoney(row.amount) + " due " + row.followUpAt + (row.broken ? " · broken" : "");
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
 * Inner content for Coder 2 CollectionCustomerDrawer
 * (`data-collections-slot="promise-to-pay"` children).
 * Promise due dates use followUpAt (ISO date) for Coder 4 Task List.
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
  const [followUpAt, setFollowUpAt] = useState("");
  const [promiseInvoices, setPromiseInvoices] = useState<string[]>([]);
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
            setError((payload && payload.error) || "Failed to load customer context");
            setData(null);
            setLoading(false);
            return;
          }
          setData({
            customerId: payload.customerId || customerId,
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
          });
          setLoading(false);
        })
        .catch(function (e) {
          if (cancelled) return;
          setError(e && e.message ? String(e.message) : "Failed to load customer context");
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
      setFollowUpAt("");
      setPromiseInvoices([]);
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
      setError((payload && payload.error) || "Could not add note");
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
        followUpAt: followUpAt,
      }),
    });
    const payload = await readJson(res);
    setBusy(null);
    if (!res.ok) {
      setError((payload && payload.error) || "Could not log promise");
      return;
    }
    setAmount("");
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
      setError((payload && payload.error) || "Could not update promise");
      return;
    }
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
      {data && data.pauseChase ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">
          Chase paused — this account has an open promise-to-pay.
        </p>
      ) : null}
      {loading && !data ? <p className="text-sm text-m-text-muted">Loading notes and promises…</p> : null}

      <section className="ui-card space-y-3 p-4">
        <h3 className="text-sm font-semibold text-white">Create a task</h3>
        <p className="text-xs leading-relaxed text-m-text-muted">
          Follow-up date places this customer on the Task List calendar. Promise-to-pay uses the same date.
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
                  <span className="text-m-text-muted"> due {row.followUpAt}</span>
                  {invoiceLabel(row) ? <span className="text-m-text-muted"> · {invoiceLabel(row)}</span> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <p className="text-sm text-m-text-muted">No broken promises on this account.</p>
      )}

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
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Amount</span>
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
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Due (followUpAt)</span>
            <input
              className="ui-input"
              type="date"
              value={followUpAt}
              onChange={function (event) {
                setFollowUpAt(event.target.value);
              }}
            />
          </label>
        </div>
        <button type="button" className="ui-btn-primary" disabled={busy === "promise" || !followUpAt} onClick={logPromise}>
          {busy === "promise" ? "Saving…" : "Log promise"}
        </button>
      </section>

      <section>
        <h3 className="mb-2 text-[11px] uppercase tracking-wide text-m-text-muted">Promises</h3>
        {promises.length === 0 ? (
          <p className="text-sm text-m-text-muted">No promises logged.</p>
        ) : (
          <ul className="space-y-2">
            {promises.map(function (row) {
              return (
                <li key={row.id} className="ui-card p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-white">{compactMoney(row.amount)}</p>
                      <p className="mt-0.5 text-xs text-m-text-muted">
                        followUpAt {row.followUpAt}
                        {invoiceLabel(row) ? " · " + invoiceLabel(row) : ""}
                        {row.pauseChase ? " · chase paused" : ""}
                      </p>
                    </div>
                    <span className={"text-xs font-semibold " + (row.broken ? "text-red-300" : "text-m-text-muted")}>
                      {statusLabel(row.status, row.broken)}
                    </span>
                  </div>
                  {row.status === "open" || row.broken ? (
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
          <h3 className="text-[11px] uppercase tracking-wide text-m-text-muted">History</h3>
          <div className="inline-flex rounded-lg border border-m-border p-0.5" role="tablist" aria-label="Note history filter">
            {(["all", "call_log", "promise_note"] as const).map(function (id) {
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
            {historyType === "promise_note" ? "No promise notes yet." : historyType === "call_log" ? "No call logs yet." : "No notes yet."}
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
