"use client";

import { useState } from "react";
import { formatMoney, PAYMENT_METHOD_LABEL, type InvoiceDetailDto, type PaymentMethodDb } from "../../../lib/service/_d_contract_shims";

const METHODS: PaymentMethodDb[] = ["cash", "check", "card", "ach", "financing"];

export default function RecordPayment({
  invoice,
  onRecord,
}: {
  invoice: InvoiceDetailDto;
  onRecord?: (input: { amount: number; method: string; reference: string; receivedOn: string }) => Promise<void> | void;
}) {
  const [amount, setAmount] = useState(String(Math.round(invoice.balance * 100) / 100));
  const [method, setMethod] = useState<PaymentMethodDb>("card");
  const [reference, setReference] = useState("");
  const [receivedOn, setReceivedOn] = useState(invoice.invoiceDate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (invoice.status === "paid" || invoice.status === "void" || invoice.balance <= 0) {
    return null;
  }
  return (
    <form
      className="mt-4 rounded-xl border border-m-border bg-m-card p-4"
      onSubmit={async function (event) {
        event.preventDefault();
        setError("");
        setBusy(true);
        try {
          if (onRecord) {
            await onRecord({
              amount: Number(amount),
              method: method === "card" ? "card-external" : method,
              reference: reference,
              receivedOn: receivedOn,
            });
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not record payment");
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="font-medium">Record payment {formatMoney(invoice.balance)}</p>
      <p className="text-xs text-m-text-muted">Manual only — no card processing.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Amount
          <input
            type="number"
            step="0.01"
            min="0.01"
            max={invoice.balance}
            value={amount}
            onChange={function (event) {
              setAmount(event.target.value);
            }}
            className="mt-1 w-full rounded-lg border border-m-border bg-m-dark px-3 py-2 tabular-nums"
          />
        </label>
        <label className="text-sm">
          Method
          <select
            value={method}
            onChange={function (event) {
              setMethod(event.target.value as PaymentMethodDb);
            }}
            className="mt-1 w-full rounded-lg border border-m-border bg-m-dark px-3 py-2"
          >
            {METHODS.map(function (m) {
              return (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </option>
              );
            })}
          </select>
        </label>
        <label className="text-sm">
          Reference
          <input
            value={reference}
            onChange={function (event) {
              setReference(event.target.value);
            }}
            className="mt-1 w-full rounded-lg border border-m-border bg-m-dark px-3 py-2"
            placeholder="Check # or terminal id"
          />
        </label>
        <label className="text-sm">
          Received on
          <input
            type="date"
            value={receivedOn}
            onChange={function (event) {
              setReceivedOn(event.target.value);
            }}
            className="mt-1 w-full rounded-lg border border-m-border bg-m-dark px-3 py-2"
          />
        </label>
      </div>
      {error ? <p className="mt-2 text-sm text-rose-300">{error}</p> : null}
      <button
        type="submit"
        disabled={busy}
        className="mt-4 rounded-lg bg-m-accent px-4 py-2 text-sm font-medium text-m-on-accent disabled:opacity-50"
      >
        Record payment
      </button>
    </form>
  );
}
