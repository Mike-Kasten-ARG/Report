import React from "react";
import { PUBLIC_UI_ERROR_MESSAGE } from "../lib/http/publicErrorMessage";
import { PickOneOrFallback } from "./PickOneTenantNotice";

export function UiLoading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="ui-loading" role="status" aria-live="polite">
      <div className="ui-spinner" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function UiError({ title, error }: { title?: string; error: string }) {
  return (
    <PickOneOrFallback
      error={error}
      title={title}
      fallback={
        <div>
          {title ? <h1 className="mb-6 text-2xl font-semibold tracking-tight text-white">{title}</h1> : null}
          <div className="ui-error" role="alert">
            <p className="font-medium text-alert-critical">API Error</p>
            <p className="mt-1 text-sm text-commentary">{PUBLIC_UI_ERROR_MESSAGE}</p>
          </div>
        </div>
      }
    />
  );
}

export function UiEmpty({ children }: { children: React.ReactNode }) {
  return <div className="ui-empty">{children}</div>;
}
