"use client";

import { type FormEvent, type ReactNode, useEffect } from "react";
import { arBtnClass, arBtnPrimaryClass } from "./McubedArFields";

export default function McubedArModal({
  title,
  children,
  onClose,
  footer,
  hideHeaderClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  hideHeaderClose?: boolean;
}) {
  useEffect(
    function () {
      function onKey(e: KeyboardEvent) {
        if (e.key === "Escape") onClose();
      }
      window.addEventListener("keydown", onKey);
      return function () {
        window.removeEventListener("keydown", onKey);
      };
    },
    [onClose]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-m-border bg-m-card p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-m-text">{title}</h2>
          {hideHeaderClose ? null : (
            <button type="button" className={arBtnClass + " min-h-11 px-3 text-sm"} onClick={onClose}>
              Close
            </button>
          )}
        </div>
        <div className="mt-4">{children}</div>
        {footer ? <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div> : null}
      </div>
    </div>
  );
}

export function McubedArFormModal({
  title,
  children,
  onClose,
  onSubmit,
  submitLabel,
  pending,
  disabled,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  onSubmit: () => void | Promise<void>;
  submitLabel: string;
  pending: boolean;
  disabled?: boolean;
}) {
  async function onForm(e: FormEvent) {
    e.preventDefault();
    if (pending || disabled) return;
    await onSubmit();
  }

  return (
    <McubedArModal
      title={title}
      onClose={function () {
        if (!pending) onClose();
      }}
    >
      <form onSubmit={onForm}>
        {children}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={arBtnClass} disabled={pending} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={arBtnPrimaryClass} disabled={pending || !!disabled}>
            {pending ? "Saving…" : submitLabel}
          </button>
        </div>
      </form>
    </McubedArModal>
  );
}
