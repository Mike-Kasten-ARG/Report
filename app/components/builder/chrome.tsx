"use client";

import type { ReactNode } from "react";

export const builderPrimaryBtn =
  "inline-flex items-center justify-center px-4 py-2 min-h-11 rounded bg-m-accent text-m-on-accent text-sm font-medium disabled:opacity-50";

export const builderSecondaryBtn =
  "inline-flex items-center justify-center px-3 py-1.5 min-h-9 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50";

const TOOL_LABELS: Record<string, string> = {
  get_executive_overview: "Morning Brief",
  get_sales_scorecard: "Sales scorecard",
  get_invoice_kpis: "Invoice Dash",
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
    <div className="flex flex-col items-center justify-center h-48 gap-3" role="status">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent" aria-hidden="true" />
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
  return (
    <div role="alert" className="mb-6 bg-red-900/20 border border-red-500/40 rounded-lg p-3 text-sm text-red-200">
      <p>{message}</p>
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
    <div className="bg-m-card border border-m-border rounded-lg p-6 sm:p-8">
      <h3 className="text-white font-semibold">{title}</h3>
      <p className="text-sm text-m-text-muted mt-2 max-w-xl leading-relaxed">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function BuilderSteps({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <ol className="grid sm:grid-cols-3 gap-3 mb-8">
      {steps.map(function (step, idx) {
        return (
          <li key={step.title} className="bg-m-card border border-m-border rounded-lg p-4">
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
      <div className="bg-m-card border border-m-border rounded-lg h-28 animate-pulse" />
      <div className="bg-m-card border border-m-border rounded-lg h-28 animate-pulse" />
    </div>
  );
}
