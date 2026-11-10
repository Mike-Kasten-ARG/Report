import React, { type ReactNode } from "react";
import { isPickOneTenantError, PICK_ONE_TENANT } from "../lib/tenantScopeConstants";

export default function PickOneTenantNotice({
  title,
  heading,
  hint,
  children,
  testId = "pick-one-tenant",
}: {
  title?: string;
  heading?: string;
  hint?: string;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div>
      {title ? <h1 className="text-2xl font-bold text-white mb-6">{title}</h1> : null}
      <div className="rounded-lg border border-m-border bg-m-card p-4" data-testid={testId}>
        <p className="text-sm font-medium text-white">{heading || PICK_ONE_TENANT}</p>
        <p className="mt-1 text-sm text-m-text-muted">
          {hint || "Choose one company in the sidebar tenant picker. Combined view is not available here."}
        </p>
        {children}
      </div>
    </div>
  );
}

/** Swap a raw error for the friendly notice when the API said Pick one tenant. */
export function PickOneOrFallback({
  error,
  title,
  fallback,
}: {
  error: unknown;
  title?: string;
  fallback: ReactNode;
}) {
  if (isPickOneTenantError(error)) {
    return <PickOneTenantNotice title={title} />;
  }
  return fallback;
}
