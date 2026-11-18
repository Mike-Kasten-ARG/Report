"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { CrmQuote } from "../../lib/crm/opportunityModel";
import { CRM_QUOTES_API_HREF, crmQuoteApiHref } from "../../lib/crm/opportunityRoutes";
import { crmApiUiErrorText } from "../../lib/crm/userFacing";
import { PUBLIC_UI_ERROR_MESSAGE } from "../../lib/http/publicErrorMessage";

export default function QuoteEditor({
  opportunityId,
  nteCustomerId,
  quote,
}: {
  opportunityId: string;
  nteCustomerId: string;
  quote?: CrmQuote | null;
}) {
  const router = useRouter();
  const isEdit = !!(quote && quote.id);
  const [open, setOpen] = useState(false);
  const [quoteNumber, setQuoteNumber] = useState(quote ? quote.quoteNumber : "");
  const [name, setName] = useState(quote ? quote.name : "");
  const [amount, setAmount] = useState(quote && quote.amount != null ? String(quote.amount) : "");
  const [status, setStatus] = useState(quote ? quote.status || "Open" : "Open");
  const [validUntil, setValidUntil] = useState(quote ? quote.validUntil : "");
  const [notes, setNotes] = useState(quote ? quote.notes : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      opportunityId: opportunityId,
      nteCustomerId: nteCustomerId,
      quoteNumber: quoteNumber,
      name: name,
      amount: amount === "" ? null : amount,
      status: status,
      validUntil: validUntil,
      notes: notes,
    };
    try {
      const url = isEdit ? crmQuoteApiHref(quote && quote.id) : CRM_QUOTES_API_HREF;
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) {
        setError(crmApiUiErrorText(data.error || "Save failed", res.status));
        return;
      }
      router.refresh();
      setOpen(false);
      if (!isEdit) {
        setQuoteNumber("");
        setName("");
        setAmount("");
        setStatus("Open");
        setValidUntil("");
        setNotes("");
        setOpen(false);
      }
    } catch {
      setError(PUBLIC_UI_ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="ui-btn px-4" onClick={function () { setOpen(true); }}>
        {isEdit ? "Edit quote" : "Add quote"}
      </button>
    );
  }

  return (
    <form onSubmit={onSubmit} className="ui-card mt-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-white">{isEdit ? "Edit quote" : "New quote"}</h3>
        {!isEdit ? (
          <button type="button" className="text-sm text-m-text-muted hover:text-white" onClick={function () { setOpen(false); }}>
            Cancel
          </button>
        ) : null}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Quote #</span>
          <input className="ui-input" value={quoteNumber} onChange={function (e) { setQuoteNumber(e.target.value); }} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Name</span>
          <input className="ui-input" value={name} onChange={function (e) { setName(e.target.value); }} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Amount</span>
          <input className="ui-input" inputMode="decimal" value={amount} onChange={function (e) { setAmount(e.target.value); }} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Status</span>
          <input className="ui-input" value={status} onChange={function (e) { setStatus(e.target.value); }} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Valid until</span>
          <input className="ui-input" type="date" value={validUntil} onChange={function (e) { setValidUntil(e.target.value); }} />
        </label>
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Notes</span>
          <textarea className="ui-input min-h-20" value={notes} onChange={function (e) { setNotes(e.target.value); }} />
        </label>
      </div>
      {error ? (
        <p className="mt-3 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-4">
        <button type="submit" className="ui-btn-primary px-4" disabled={busy}>
          {busy ? "Saving…" : isEdit ? "Save quote" : "Create quote"}
        </button>
      </div>
    </form>
  );
}