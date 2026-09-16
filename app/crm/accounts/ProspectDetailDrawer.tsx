"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { CrmProspect } from "../../lib/crm/prospectModel";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="ui-card px-3 py-2">
      <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm text-white">{children}</dd>
    </div>
  );
}

function dash(value: string): string {
  return value ? value : "—";
}

export default function ProspectDetailDrawer({
  prospect,
  onClose,
}: {
  prospect: CrmProspect | null;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(
    function () {
      if (!prospect) return;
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
    [prospect, onClose]
  );

  if (!prospect) return null;

  return (
    <div className="fixed inset-0 z-[70] flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close prospect drawer" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="crm-prospect-drawer-title"
        className="relative z-[71] flex h-full w-full max-w-md flex-col border-l border-m-border bg-m-sidebar shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-m-border px-4 py-4">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Prospect</p>
            <h2 id="crm-prospect-drawer-title" className="mt-1 truncate text-lg font-semibold text-white">
              {prospect.companyName}
            </h2>
            <p className="truncate text-xs text-m-text-muted">{prospect.contactName || prospect.status}</p>
          </div>
          <button ref={closeRef} type="button" className="ui-btn px-3 text-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <dl className="grid grid-cols-1 gap-3 text-sm">
            <Field label="Company / account">{dash(prospect.companyName)}</Field>
            <Field label="Contact name">{dash(prospect.contactName)}</Field>
            <Field label="Email">
              {prospect.email ? (
                <a href={"mailto:" + prospect.email} className="text-m-accent hover:underline">
                  {prospect.email}
                </a>
              ) : (
                "—"
              )}
            </Field>
            <Field label="Phone">
              {prospect.phone ? (
                <a href={"tel:" + prospect.phone} className="text-m-accent hover:underline">
                  {prospect.phone}
                </a>
              ) : (
                "—"
              )}
            </Field>
            <Field label="Status">{dash(prospect.status)}</Field>
            <Field label="Converted account">
              {prospect.convertedAccountHref && prospect.convertedNteCustomerId ? (
                <Link href={prospect.convertedAccountHref} className="font-medium text-m-accent hover:underline">
                  {prospect.convertedNteCustomerId}
                </Link>
              ) : (
                "—"
              )}
            </Field>
            <Field label="Notes">{dash(prospect.notes)}</Field>
            <Field label="Created">{dash(prospect.createdAt)}</Field>
          </dl>
        </div>
      </aside>
    </div>
  );
}
