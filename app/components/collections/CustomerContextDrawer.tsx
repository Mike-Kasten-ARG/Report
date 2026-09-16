"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { CollectionNote, CollectionPromise } from "../../lib/collections/types";

type InvoiceOption = {
  invoiceNum: string;
  balance?: number;
};

type CustomerContext = {
  customerId: string;
  promises: CollectionPromise[];
  notes: CollectionNote[];
  brokenPromises: CollectionPromise[];
};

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

async function readJson(res: Response) {
  return res.json().catch(function () {
    return null;
  });
}

/**
 * Customer drawer for Collection Letters: call notes, log promise-to-pay, show broken promises.
 * Promise due dates use shared field followUpAt (ISO date) for Coder 4 Task List calendar.
 */
export default function CustomerContextDrawer({
  open,
  onClose,
  customerId,
  customerName,
  invoices,
}: {
  open: boolean;
  onClose: () => void;
  customerId: string;
  customerName: string;
  invoices?: InvoiceOption[];
}) {
  const titleId = useId();
  const panelId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [data, setData] = useState<CustomerContext | null>(null);
  const [noteBody, setNoteBody] = useState("");
  const [noteInvoice, setNoteInvoice] = useState("");
  const [amount, setAmount] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  const [promiseInvoice, setPromiseInvoice] = useState("");
  const [busy, setBusy] = useState<"note" | "promise" | string | null>(null);

  const load = useCallback(
    function () {
      if (!open || !customerId) return;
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
            notes: Array.isArray(payload.notes) ? payload.notes : [],
            brokenPromises: Array.isArray(payload.brokenPromises) ? payload.brokenPromises : [],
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
    [open, customerId]
  );

  useEffect(
    function () {
      return load();
    },
    [load]
  );

  useEffect(
    function () {
      if (!open) return;
      setFlash(null);
      setNoteBody("");
      setNoteInvoice("");
      setAmount("");
      setFollowUpAt("");
      setPromiseInvoice("");
      const previous = document.activeElement as HTMLElement | null;
      const timer = window.setTimeout(function () {
        if (closeRef.current) closeRef.current.focus();
      }, 0);
      function onKey(event: KeyboardEvent) {
        if (event.key === "Escape") onClose();
      }
      document.addEventListener("keydown", onKey);
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return function () {
        window.clearTimeout(timer);
        document.removeEventListener("keydown", onKey);
        document.body.style.overflow = prevOverflow;
        if (previous && typeof previous.focus === "function") previous.focus();
      };
    },
    [open, onClose]
  );

  if (!open) return null;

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
    setFlash("Note saved.");
    load();
  }

  async function logPromise() {
    setBusy("promise");
    setError(null);
    setFlash(null);
    const selected = invoiceOptions.find(function (row) {
      return row.invoiceNum === promiseInvoice;
    });
    const res = await fetch("/api/collections/promises", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customerId,
        customerName: customerName,
        invoiceNum: promiseInvoice || null,
        amount: amount === "" && selected ? selected.balance : amount,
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
    <div className="fixed inset-0 z-[60] flex justify-end">
      <button type="button" className="hidden flex-1 bg-black/55 backdrop-blur-[2px] sm:block" onClick={onClose} aria-label="Close customer context" />
      <section
        id={panelId}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-dvh max-h-dvh w-full flex-col border-l border-m-border bg-m-sidebar shadow-2xl sm:max-w-lg"
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        <header className="flex items-start justify-between gap-3 border-b border-m-border p-4">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Customer context</p>
            <h2 id={titleId} className="mt-1 truncate text-lg font-semibold tracking-tight text-white">
              {customerName || customerId}
            </h2>
            <p className="mt-0.5 truncate text-xs text-m-text-muted">{customerId}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="ui-btn shrink-0 px-3 text-m-text-muted hover:text-white"
            aria-label="Close"
          >
            Close
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {error ? (
            <div className="ui-error" role="alert">
              <p className="text-sm text-red-200">{error}</p>
            </div>
          ) : null}
          {flash ? <p className="text-sm text-green-300">{flash}</p> : null}
          {loading && !data ? <p className="text-sm text-m-text-muted">Loading notes and promises…</p> : null}

          {broken.length ? (
            <section className="rounded-xl border border-red-500/40 bg-red-950/25 p-4">
              <p className="text-[11px] uppercase tracking-wide text-red-300">Broken promises</p>
              <ul className="mt-3 space-y-2">
                {broken.map(function (row) {
                  return (
                    <li key={row.id} className="text-sm text-white">
                      <span className="font-medium">{compactMoney(row.amount)}</span>
                      <span className="text-m-text-muted"> due {row.followUpAt}</span>
                      {row.invoiceNum ? <span className="text-m-text-muted"> · {row.invoiceNum}</span> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : (
            <p className="text-sm text-m-text-muted">No broken promises on this account.</p>
          )}

          <section className="ui-card space-y-3 p-4">
            <h3 className="text-sm font-semibold text-white">Add note</h3>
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
            ) : null}
            <label className="block">
              <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Call note</span>
              <textarea
                className="ui-input min-h-[6rem] py-2"
                value={noteBody}
                onChange={function (event) {
                  setNoteBody(event.target.value);
                }}
                placeholder="Spoke with AP, promised check Friday…"
              />
            </label>
            <button type="button" className="ui-btn-primary" disabled={busy === "note" || !noteBody.trim()} onClick={addNote}>
              {busy === "note" ? "Saving…" : "Save note"}
            </button>
          </section>

          <section className="ui-card space-y-3 p-4">
            <h3 className="text-sm font-semibold text-white">Log promise-to-pay</h3>
            {invoiceOptions.length ? (
              <label className="block">
                <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Invoice (optional)</span>
                <select
                  className="ui-input"
                  value={promiseInvoice}
                  onChange={function (event) {
                    const next = event.target.value;
                    setPromiseInvoice(next);
                    const match = invoiceOptions.find(function (row) {
                      return row.invoiceNum === next;
                    });
                    if (match && match.balance != null && amount === "") {
                      setAmount(String(match.balance));
                    }
                  }}
                >
                  <option value="">Account</option>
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
                            {row.invoiceNum ? " · " + row.invoiceNum : ""}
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
            <h3 className="mb-2 text-[11px] uppercase tracking-wide text-m-text-muted">Notes</h3>
            {notes.length === 0 ? (
              <p className="text-sm text-m-text-muted">No call notes yet.</p>
            ) : (
              <ul className="space-y-2">
                {notes.map(function (row) {
                  return (
                    <li key={row.id} className="ui-card p-3">
                      <p className="whitespace-pre-wrap text-sm text-white">{row.body}</p>
                      <p className="mt-2 text-xs text-m-text-muted">
                        {fmtStamp(row.createdAt)}
                        {row.createdBy ? " · " + row.createdBy : ""}
                        {row.invoiceNum ? " · " + row.invoiceNum : ""}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </section>
    </div>
  );
}
