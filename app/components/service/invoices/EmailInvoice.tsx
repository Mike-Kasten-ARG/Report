"use client";

import { useState } from "react";
import type { InvoiceDetailDto } from "../../../lib/service/dView";

export default function EmailInvoice({
  invoice,
  emailConfigured,
}: {
  invoice: InvoiceDetailDto;
  emailConfigured: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(invoice.customerEmail || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  if (!emailConfigured) {
    return <p className="text-sm text-m-text-muted">Email isn't configured.</p>;
  }

  if (!open) {
    return (
      <button
        type="button"
        className="text-sm text-m-text underline"
        onClick={function () {
          setOpen(true);
          setError("");
          setDone("");
        }}
      >
        Email invoice
      </button>
    );
  }

  return (
    <form
      className="mt-2 max-w-md rounded-xl border border-m-border bg-m-card p-4"
      onSubmit={async function (event) {
        event.preventDefault();
        setBusy(true);
        setError("");
        setDone("");
        try {
          const res = await fetch("/api/service/invoices/" + encodeURIComponent(invoice.id) + "/email", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ to: to }),
          });
          const packed = await res.json().catch(function () {
            return {};
          });
          if (res.status >= 500) {
            setError(packed.error || "Email isn't configured.");
            return;
          }
          if (!packed.ok) {
            setError(packed.error || "Email isn't configured.");
            return;
          }
          setDone("Sent to " + to.trim());
          setOpen(false);
        } catch {
          setError("Email isn't configured.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm font-medium">Email invoice</p>
      <p className="mt-1 text-xs text-m-text-muted">CSV attachment. Review the To address before sending.</p>
      <label className="mt-3 block text-xs text-m-text-muted">
        To
        <input
          type="email"
          value={to}
          onChange={function (event) {
            setTo(event.target.value);
          }}
          className="mt-1 w-full rounded border border-m-border bg-m-card px-2 py-1.5 text-sm text-m-text"
          required
        />
      </label>
      {error ? <p className="mt-2 text-sm text-rose-800 dark:text-rose-300">{error}</p> : null}
      {done ? <p className="mt-2 text-sm text-m-text-muted">{done}</p> : null}
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-m-accent px-3 py-1.5 text-sm font-medium text-m-on-accent disabled:opacity-60"
        >
          {busy ? "Sending…" : "Send CSV"}
        </button>
        <button
          type="button"
          className="rounded-lg border border-m-border px-3 py-1.5 text-sm"
          onClick={function () {
            setOpen(false);
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
