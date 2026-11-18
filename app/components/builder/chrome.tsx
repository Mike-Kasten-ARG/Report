"use client";

import type { ReactNode } from "react";
import PickOneTenantNotice from "../PickOneTenantNotice";
import { PUBLIC_UI_ERROR_MESSAGE } from "../../lib/http/publicErrorMessage";
import { isPickOneTenantError } from "../../lib/tenantScopeConstants";
import { UiEmpty } from "../UiStates";

export const builderPrimaryBtn = "ui-btn-primary disabled:cursor-not-allowed disabled:opacity-50";

export const builderSecondaryBtn = "ui-btn text-xs disabled:cursor-not-allowed disabled:opacity-50";

const TOOL_LABELS: Record<string, string> = {
  get_executive_overview: "Morning Brief",
  get_sales_scorecard: "Sales Scorecard",
  get_invoice_kpis: "Invoice Dashboard",
  get_ar_ap_summary: "AR & AP",
  get_purchasing_overview: "Purchasing",
};

export function toolLabel(tool: string) {
  return TOOL_LABELS[tool] || tool.replace(/^get_/, "").replace(/_/g, " ");
}

export function toolListLabel(tools: string[]) {
  const labels: string[] = [];
  for (let i = 0; i < tools.length; i++) {
    const label = toolLabel(tools[i]);
    let seen = false;
    for (let j = 0; j < labels.length; j++) {
      if (labels[j] === label) seen = true;
    }
    if (!seen) labels.push(label);
  }
  return labels.join(" · ");
}

export function BuilderLoading({ label }: { label: string }) {
  return (
    <div className="ui-loading h-48" role="status" aria-live="polite">
      <div className="ui-spinner" aria-hidden="true" />
      <p className="text-sm text-m-text-muted">{label}</p>
    </div>
  );
}

export function BuilderError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  if (isPickOneTenantError(message)) {
    return <PickOneTenantNotice />;
  }
  return (
    <div role="alert" className="ui-error mb-6 text-sm text-red-200">
      <p>{PUBLIC_UI_ERROR_MESSAGE}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="mt-2 text-xs text-white hover:text-m-accent underline">
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function BuilderEmpty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <UiEmpty>
      <h3 className="text-white font-semibold">{title}</h3>
      <p className="mt-2 max-w-xl mx-auto leading-relaxed">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </UiEmpty>
  );
}

export function BuilderSteps({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <ol className="grid sm:grid-cols-3 gap-3 mb-8">
      {steps.map(function (step, idx) {
        return (
          <li key={step.title} className="ui-card p-4">
            <p className="text-[11px] uppercase tracking-wide text-m-accent font-semibold">Step {idx + 1}</p>
            <p className="text-white font-medium mt-1">{step.title}</p>
            <p className="text-xs text-m-text-muted mt-1 leading-relaxed">{step.body}</p>
          </li>
        );
      })}
    </ol>
  );
}

export function BuilderTemplateSkeleton() {
  return (
    <div className="grid md:grid-cols-2 gap-3 mb-10">
      <div className="ui-card h-28 animate-pulse" />
      <div className="ui-card h-28 animate-pulse" />
    </div>
  );
}
