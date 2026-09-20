"use client";

import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import type { LetterCustomer } from "../../lib/collections/invoiceShape";
import { formatMoney } from "../../lib/format/display";
import Customer360Link from "../Customer360Link";
import CustomerLogoUploader from "./CustomerLogoUploader";

/**
 * Customer detail drawer used by Collection Letters.
 * Coder 5: mount Promise-to-pay + promise notes / call logs / exceptions in `children` or the named region below.
 * Do not put aging homepage or task-list workflow here.
 */
export default function CollectionCustomerDrawer({
  customer,
  onClose,
  children,
}: {
  customer: LetterCustomer | null;
  onClose: () => void;
  children?: ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(
    function () {
      if (!customer) return;
      const timer = window.setTimeout(function () {
        if (closeRef.current) closeRef.current.focus();
      }, 0);
      function onKey(event: KeyboardEvent) {
        if (event.key === "Escape") onClose();
      }
      document.addEventListener("keydown", onKey);
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return function () {
        window.clearTimeout(timer);
        document.removeEventListener("keydown", onKey);
        document.body.style.overflow = prev;
      };
    },
    [customer, onClose]
  );

  if (!customer) return null;

  return (
    <div className="fixed inset-0 z-[70] flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close customer drawer" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="collection-customer-drawer-title"
        className="relative z-[71] flex h-full w-full max-w-md flex-col border-l border-m-border bg-m-sidebar shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-m-border px-4 py-4">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Customer</p>
            <h2 id="collection-customer-drawer-title" className="mt-1 truncate text-lg font-semibold text-white">
              <Customer360Link customerId={customer.id}>{customer.name}</Customer360Link>
            </h2>
            <p className="truncate text-xs text-m-text-muted">{customer.id}</p>
          </div>
          <button ref={closeRef} type="button" className="ui-btn px-3 text-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="ui-card px-3 py-2">
              <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Invoices</dt>
              <dd className="mt-1 text-white">{customer.invoiceCount}</dd>
            </div>
            <div className="ui-card px-3 py-2">
              <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">Open balance</dt>
              <dd className="mt-1 text-white">
                {formatMoney(customer.balance, { digits: 0, empty: "$0" })}
              </dd>
            </div>
          </dl>
          <div className="mt-5">
            <CustomerLogoUploader customerId={customer.id} customerName={customer.name} />
          </div>
          <div data-collections-slot="promise-to-pay" className="mt-5">
            {children || (
              <div className="rounded-xl border border-dashed border-m-border bg-m-card/40 px-3 py-4 text-sm text-m-text-muted">
                Promise-to-pay, promise notes, and call logs will mount here.
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
