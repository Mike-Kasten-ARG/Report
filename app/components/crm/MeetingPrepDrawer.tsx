"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { CrmMeetingPrepContext } from "../../lib/crm/meetingPrep";

function Beat({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="ui-card px-3 py-2">
      <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-1 text-sm leading-relaxed text-white">{value}</dd>
    </div>
  );
}

export default function MeetingPrepDrawer({
  open,
  loading,
  error,
  context,
  onClose,
}: {
  open: boolean;
  loading: boolean;
  error: string;
  context: CrmMeetingPrepContext | null;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(
    function () {
      if (!open) return;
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
    [open, onClose]
  );

  if (!open) return null;

  const brief = context && context.brief;
  const title = (context && context.accountName) || "Meeting Brief";

  return (
    <div className="fixed inset-0 z-[70] flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close meeting brief" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="crm-meeting-prep-title"
        className="relative z-[71] flex h-full w-full max-w-md flex-col border-l border-m-border bg-m-sidebar shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-m-border px-4 py-4">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Prep this meeting</p>
            <h2 id="crm-meeting-prep-title" className="mt-1 truncate text-lg font-semibold text-white">
              {title}
            </h2>
            <p className="text-xs text-m-text-muted">
              {context && context.salesman
                ? "Rep " + context.salesman + " · ~60-second Brief"
                : "~60-second Brief · CRM signals only"}
            </p>
          </div>
          <button ref={closeRef} type="button" className="ui-btn px-3 text-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {loading ? (
            <p className="text-sm text-m-text-muted">Assembling the Brief…</p>
          ) : error ? (
            <p className="text-sm text-alert-critical">{error}</p>
          ) : context ? (
            <>
              {context.text ? (
                <p className="text-sm leading-relaxed text-white">{context.text}</p>
              ) : context.headline ? (
                <p className="text-sm font-medium text-white">{context.headline}</p>
              ) : (
                <p className="text-sm text-m-text-muted">No meeting signals on file yet.</p>
              )}
              {context.sourceNote ? <p className="mt-3 text-xs text-m-text-muted">{context.sourceNote}</p> : null}
              {brief ? (
                <dl className="mt-5 grid grid-cols-1 gap-3">
                  <Beat label="Recent buy" value={brief.recentBuy} />
                  <Beat label="Variance" value={brief.varianceFlash} />
                  <Beat label="Open opportunities" value={brief.openOpps} />
                  <Beat label="Last touch" value={brief.lastTouch} />
                  <Beat label="Open with" value={brief.ask} />
                </dl>
              ) : null}
              <div className="mt-5 flex flex-wrap gap-2">
                {context.hrefs && context.hrefs.account ? (
                  <Link href={context.hrefs.account} className="ui-btn-primary px-4 text-sm" onClick={onClose}>
                    Open account
                  </Link>
                ) : null}
                <Link href="/crm/opportunities" className="ui-btn px-4 text-sm" onClick={onClose}>
                  Pipeline
                </Link>
              </div>
            </>
          ) : (
            <p className="text-sm text-m-text-muted">No meeting Brief yet.</p>
          )}
        </div>
      </aside>
    </div>
  );
}
