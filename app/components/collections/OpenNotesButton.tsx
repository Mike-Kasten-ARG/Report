"use client";

import { useState, type ReactNode } from "react";
import type { CollectionNoteType } from "../../lib/collections/noteModel";
import CustomerContextDrawer from "./CustomerContextDrawer";
import type { PromiseNotesInvoice } from "./PromiseNotesPanel";

/**
 * Drop-in promise-note / call-log entry.
 * Task List create-task + follow-up calendar is a separate P0 — do not mount
 * this from those files in this PR. Notes page and Letters use the drawer
 * directly; another agent can import this button onto Task List later.
 */
export default function OpenNotesButton({
  customerId,
  customerName,
  invoices,
  defaultNoteType,
  className,
  children,
}: {
  customerId: string;
  customerName: string;
  invoices?: PromiseNotesInvoice[];
  defaultNoteType?: CollectionNoteType;
  className?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = String(customerId || "").trim();
  if (!id) return null;

  return (
    <>
      <button
        type="button"
        className={className || "ui-btn px-3 text-xs"}
        aria-label={"Open promise notes and call logs for " + (customerName || id)}
        onClick={function () {
          setOpen(true);
        }}
      >
        {children || "Notes"}
      </button>
      <CustomerContextDrawer
        open={open}
        onClose={function () {
          setOpen(false);
        }}
        customerId={id}
        customerName={customerName || id}
        invoices={invoices}
        defaultNoteType={defaultNoteType}
      />
    </>
  );
}
