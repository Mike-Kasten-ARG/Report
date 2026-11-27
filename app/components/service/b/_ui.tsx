"use client";

import type { ReactNode } from "react";
import { apiUiErrorText } from "../../../lib/http/publicErrorMessage";
import { UiEmpty, UiError, UiLoading } from "../../UiStates";

export { UiEmpty, UiError, UiLoading };

export function ServiceHeading({
  eyebrow,
  title,
  sub,
  actions,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">{eyebrow}</p> : null}
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">{title}</h1>
        {sub ? <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function serviceFetchError(error: unknown, status?: number) {
  return apiUiErrorText(error, status);
}

export function ServiceError({ title, error, status, onRetry }: { title?: string; error: string; status?: number; onRetry?: () => void }) {
  return <UiError title={title} error={error} status={status} onRetry={onRetry} />;
}

export const btnPrimary =
  "inline-flex items-center justify-center rounded-md bg-m-accent px-3 py-2 text-sm font-medium text-m-on-accent hover:opacity-90";
export const btnGhost =
  "inline-flex items-center justify-center rounded-md border border-m-border bg-m-card px-3 py-2 text-sm text-white hover:bg-white/5";
export const inputClass =
  "w-full rounded-md border border-m-border bg-m-dark px-3 py-2 text-sm text-white placeholder:text-m-text-muted";
export const inputNarrow =
  "rounded-md border border-m-border bg-m-dark px-2 py-2 text-sm text-white placeholder:text-m-text-muted";
export const tableClass = "min-w-full text-sm";
export const thClass = "px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-m-text-muted";
export const tdClass = "px-3 py-2 text-white/90";
