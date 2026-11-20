import React from "react";
import { PUBLIC_UI_ERROR_HEADING, PUBLIC_UI_ERROR_MESSAGE, apiUiErrorText } from "../lib/http/publicErrorMessage";
import { PickOneOrFallback } from "./PickOneTenantNotice";

export function UiLoading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="ui-loading" role="status" aria-live="polite">
      <div className="ui-spinner" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function UiError({
  title,
  error,
  onRetry,
  status,
}: {
  title?: string;
  error: string;
  onRetry?: () => void;
  status?: number;
}) {
  const code = Number(status);
  const copy =
    code === 503 || (code >= 400 && code < 500) ? apiUiErrorText(error, status) : PUBLIC_UI_ERROR_MESSAGE;
  return (
    <PickOneOrFallback
      error={error}
      title={title}
      fallback={
        <div>
          {title ? <h1 className="mb-6 text-2xl font-semibold tracking-tight text-white">{title}</h1> : null}
          <div className="ui-error" role="alert">
            <p className="font-medium text-alert-critical">{PUBLIC_UI_ERROR_HEADING}</p>
            <p className="mt-1 text-sm text-commentary">{copy}</p>
            {onRetry ? (
              <button type="button" className="ui-btn mt-3 text-sm" onClick={onRetry}>
                Retry
              </button>
            ) : null}
          </div>
        </div>
      }
    />
  );
}

export function UiEmpty({ children }: { children: React.ReactNode }) {
  return <div className="ui-empty">{children}</div>;
}
