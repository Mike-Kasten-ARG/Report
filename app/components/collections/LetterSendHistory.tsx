"use client";

import { useEffect, useState } from "react";
import { UiEmpty, UiError, UiLoading } from "../UiStates";
import { fetchLetterSends, type LetterSendListResult } from "../../lib/collections/letterClient";
import { letterSendSkipLabel, letterSendStatusLabel } from "../../lib/collections/letterSendSafeguards";

function statusTone(status: string): string {
  if (status === "mocked" || status === "dry_run") return "text-emerald-200";
  if (status === "bounced" || status === "failed") return "text-red-200";
  if (status === "blocked") return "text-red-200";
  if (status === "skipped") return "text-amber-200";
  return "text-m-text-muted";
}

export default function LetterSendHistory({ refreshKey }: { refreshKey?: number }) {
  const [result, setResult] = useState<LetterSendListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState(0);

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      fetchLetterSends().then(function (next) {
        if (cancelled) return;
        setLoading(false);
        setResult(next);
        setStatus(next.status);
        setError(next.status === 401 ? "Unauthorized" : next.error);
      });
      return function () {
        cancelled = true;
      };
    },
    [refreshKey]
  );

  const events = result ? result.events : [];

  return (
    <section className="doc-form mt-6 p-4" data-collections-slot="letter-send-history">
      <p className="doc-label">Outbound send history</p>
      <h2 className="text-lg font-semibold text-white">Who was recorded, skipped, blocked, or bounced</h2>
      <p className="mt-1 max-w-3xl text-sm text-m-text-muted">
        Complete ledger of recorded Collections letters. Ask Mike can quote this history; he cannot send.
      </p>
      {loading ? <UiLoading label="Loading send history" /> : null}
      {error && !events.length ? (
        <div className="mt-3">
          <UiError error={error} status={status} />
        </div>
      ) : null}
      {!loading && !events.length && !error ? (
        <UiEmpty>No outbound letter sends recorded yet.</UiEmpty>
      ) : null}
      {events.length ? (
        <>
          <ul className="mt-3 space-y-3 sm:hidden" aria-label="Outbound send history">
            {events.map(function (event) {
              return (
                <li key={event.id} className="rounded-lg border border-m-border/70 bg-m-dark/30 px-3 py-3">
                  <p className="text-xs text-m-text-muted">{event.when.replace("T", " ").slice(0, 16)}</p>
                  <p className="mt-1 font-medium text-white">{event.customerName || event.customerId}</p>
                  <p className="text-xs text-m-text-muted">{event.customerId}</p>
                  <p className="mt-2 text-xs">
                    {event.recipient || "—"}
                    {event.emailSource ? <span className="ml-1 text-m-text-muted">({event.emailSource})</span> : null}
                  </p>
                  <p className={"mt-2 text-xs " + statusTone(event.status)}>
                    {letterSendStatusLabel(event.status)}
                    {event.skipReason ? (
                      <span className="mt-1 block text-m-text-muted">{letterSendSkipLabel(event.skipReason)}</span>
                    ) : null}
                    {event.error ? <span className="mt-1 block text-red-200">{event.error}</span> : null}
                  </p>
                  <p className="mt-2 break-words text-xs text-white/80">
                    {event.subject || "—"}
                    {event.filename ? <span className="mt-1 block text-m-text-muted">{event.filename}</span> : null}
                  </p>
                  <p className="mt-2 text-xs text-m-text-muted">
                    {event.invoiceIds.length}
                    {event.invoiceIds.length ? " · " + event.invoiceIds.slice(0, 3).join(", ") : ""}
                    {event.invoiceIds.length > 3 ? "…" : ""}
                  </p>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[48rem] text-sm">
              <thead>
                <tr className="border-b border-m-border text-left text-[11px] uppercase tracking-wide text-m-text-muted">
                  <th className="px-2 py-2">When</th>
                  <th className="px-2 py-2">Customer</th>
                  <th className="px-2 py-2">Recipient</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Subject / file</th>
                  <th className="px-2 py-2">Invoices</th>
                </tr>
              </thead>
              <tbody>
                {events.map(function (event) {
                  return (
                    <tr key={event.id} className="border-b border-m-border/50 align-top">
                      <td className="px-2 py-2 text-xs text-m-text-muted">{event.when.replace("T", " ").slice(0, 16)}</td>
                      <td className="px-2 py-2">
                        <p className="text-white">{event.customerName || event.customerId}</p>
                        <p className="text-xs text-m-text-muted">{event.customerId}</p>
                      </td>
                      <td className="px-2 py-2 text-xs">
                        {event.recipient || "—"}
                        {event.emailSource ? <span className="block text-m-text-muted">{event.emailSource}</span> : null}
                      </td>
                      <td className={"px-2 py-2 text-xs " + statusTone(event.status)}>
                        {letterSendStatusLabel(event.status)}
                        {event.skipReason ? (
                          <span className="mt-1 block text-m-text-muted">{letterSendSkipLabel(event.skipReason)}</span>
                        ) : null}
                        {event.error ? <span className="mt-1 block text-red-200">{event.error}</span> : null}
                      </td>
                      <td className="px-2 py-2 text-xs text-white/80">
                        {event.subject || "—"}
                        {event.filename ? <span className="mt-1 block text-m-text-muted">{event.filename}</span> : null}
                      </td>
                      <td className="px-2 py-2 text-xs text-m-text-muted">
                        {event.invoiceIds.length}
                        {event.invoiceIds.length ? " · " + event.invoiceIds.slice(0, 3).join(", ") : ""}
                        {event.invoiceIds.length > 3 ? "…" : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
