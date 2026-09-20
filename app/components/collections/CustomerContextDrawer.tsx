"use client";

import { useEffect, useId, useRef } from "react";
import type { CollectionNoteType } from "../../lib/collections/noteModel";
import PromiseNotesPanel, { type PromiseNotesInvoice } from "./PromiseNotesPanel";

/**
 * Standalone drawer chrome. Letters mounts PromiseNotesPanel into CollectionCustomerDrawer children.
 */
export default function CustomerContextDrawer({
  open,
  onClose,
  customerId,
  customerName,
  invoices,
  defaultNoteType,
}: {
  open: boolean;
  onClose: () => void;
  customerId: string;
  customerName: string;
  invoices?: PromiseNotesInvoice[];
  defaultNoteType?: CollectionNoteType;
}) {
  const titleId = useId();
  const panelId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(
    function () {
      if (!open) return;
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
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Customer context · notes and exceptions</p>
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
        <div className="flex-1 overflow-y-auto p-4">
          <PromiseNotesPanel
            customerId={customerId}
            customerName={customerName}
            invoices={invoices}
            defaultNoteType={defaultNoteType}
          />
        </div>
      </section>
    </div>
  );
}
