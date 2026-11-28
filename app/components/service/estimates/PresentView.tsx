"use client";

import { useState } from "react";
import "../print.css";
import { monthlyPayment } from "../../../lib/service/pricing";
import {
  formatMoney,
  formatServiceDateTime,
  formatServiceLongDate,
  type CompanySettings,
  type EstimateDetailDto,
} from "../../../lib/service/dView";
import { EstimateStatusChip } from "../chips";

export default function PresentView({
  estimate,
  settings,
  print,
  onClose,
  onSign,
  onDecline,
}: {
  estimate: EstimateDetailDto;
  settings: CompanySettings;
  print?: boolean;
  onClose?: () => void;
  onSign?: (input: {
    optionId: string;
    signedBy: string;
    agreed: boolean;
    expectedTotal: number;
    snappedAt: string | null;
  }) => Promise<void> | void;
  onDecline?: () => Promise<void> | void;
}) {
  const [chosen, setChosen] = useState<string | null>(estimate.soldOptionId);
  const [name, setName] = useState(estimate.signedBy || "");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const sold = estimate.status === "sold";
  const job = estimate.job;
  const dateLabel = formatServiceLongDate(estimate.presentedAt || estimate.createdAt, settings.timezone);

  return (
    <div
      className={
        print
          ? "service-print-doc fixed inset-0 z-[60] overflow-auto bg-white text-slate-900"
          : "service-present-overlay fixed inset-0 z-[60] overflow-auto bg-m-dark text-m-text"
      }
    >
      {print ? null : (
        <div className="flex items-center justify-between border-b border-m-border bg-m-sidebar px-4 py-3 text-sm">
          <p className="text-m-text-muted">Customer view · prices only, no costs or margins</p>
          {onClose ? (
            <button type="button" className="rounded-lg border border-m-border px-3 py-1.5" onClick={onClose}>
              Close
            </button>
          ) : null}
        </div>
      )}
      <div className="mx-auto max-w-5xl px-4 py-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-lg font-semibold">{settings.companyName}</p>
            {settings.companyAddress ? <p className="text-sm text-m-text-muted">{settings.companyAddress}</p> : null}
          </div>
          <div className="text-right text-sm">
            <p className="font-medium">Estimate EST-{estimate.number}</p>
            <p>{job ? job.customerName : ""}</p>
            <p className="text-m-text-muted">
              {job ? [job.address, job.city].filter(Boolean).join(", ") : ""}
            </p>
            {job && job.number != null ? <p>Job #{job.number}</p> : null}
            <p className="text-m-text-muted">{dateLabel}</p>
            <div className="mt-2 flex justify-end">
              <EstimateStatusChip status={estimate.status} />
            </div>
          </div>
        </header>
        <h1 className="mt-8 text-3xl font-semibold">{estimate.name}</h1>
        <p className="mt-2 max-w-2xl text-m-text-muted">
          Choose the option that works best for you. Every option includes our workmanship guarantee.
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {estimate.options.map(function (option) {
            const monthly = monthlyPayment(
              option.totals.total,
              settings.financeApr ?? settings.apr,
              settings.financeTermMonths ?? settings.termMonths
            );
            const selected = chosen === option.id;
            const hasReplace = option.lines.some(function (line) {
              return line.kind === "assembly" && line.mode === "full";
            });
            return (
              <article
                key={option.id}
                className={`rounded-2xl border bg-m-card p-5 ${selected ? "border-m-accent ring-1 ring-m-accent" : "border-m-border"}`}
              >
                <div className="flex items-start justify-between">
                  <h2 className="text-lg font-semibold">{option.name}</h2>
                  {hasReplace ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                      New equipment
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-3xl font-semibold tabular-nums">{formatMoney(option.totals.total)}</p>
                <p className="text-sm text-m-text-muted">
                  or about {formatMoney(monthly)}/mo
                  <span className="block text-xs">
                    Example: {(settings.apr * 100).toFixed(2)}% APR, {settings.termMonths} months
                  </span>
                </p>
                <ul className="mt-4 space-y-2 text-sm">
                  {option.lines.map(function (line) {
                    return (
                      <li key={line.id}>
                        <span className="text-emerald-800 dark:text-emerald-300">✓</span> {line.copy.title}
                        {line.copy.detail.length ? (
                          <p className="pl-4 text-xs text-m-text-muted">{line.copy.detail.join(" · ")}</p>
                        ) : null}
                      </li>
                    );
                  })}
                  {option.discountPct > 0 ? (
                    <li className="text-amber-900 dark:text-amber-200">You save {formatMoney(option.totals.discount)}</li>
                  ) : null}
                </ul>
                {sold || print ? null : (
                  <button
                    type="button"
                    className="mt-5 w-full rounded-lg border border-m-border py-2 text-sm hover:bg-m-dark"
                    onClick={function () {
                      setChosen(option.id);
                    }}
                  >
                    Choose this option
                  </button>
                )}
              </article>
            );
          })}
        </div>
        {sold ? (
          <div className="mt-8 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5">
            <p className="text-lg font-semibold">Thank you. Your work is approved.</p>
            <p className="text-sm text-m-text-muted">
              Signed by {estimate.signedBy}
              {estimate.signedAt ? " · " + formatServiceDateTime(estimate.signedAt, settings.timezone) : ""}
            </p>
          </div>
        ) : print ? null : (
          <div className="mt-8 rounded-xl border border-m-border bg-m-card p-5">
            <p className="font-semibold">Approve</p>
            <label className="mt-3 block text-sm">
              Typed full name
              <input
                value={name}
                onChange={function (event) {
                  setName(event.target.value);
                }}
                className="mt-1 w-full rounded-lg border border-m-border bg-m-dark px-3 py-2"
                placeholder="Customer name"
              />
            </label>
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={agreed}
                onChange={function (event) {
                  setAgreed(event.target.checked);
                }}
              />
              I approve this work and price.
            </label>
            <button
              type="button"
              disabled={busy || !chosen || !name.trim() || !agreed}
              className="mt-4 rounded-lg bg-m-accent px-4 py-2 text-sm font-medium text-m-on-accent disabled:opacity-50"
              onClick={async function () {
                if (!onSign || !chosen) return;
                setBusy(true);
                try {
                  const option = estimate.options.find(function (o) {
                    return o.id === chosen;
                  });
                  await onSign({
                    optionId: chosen,
                    signedBy: name.trim(),
                    agreed: agreed,
                    expectedTotal: option ? option.totals.total : 0,
                    snappedAt: option ? option.snappedAt : null,
                  });
                } finally {
                  setBusy(false);
                }
              }}
            >
              Approve and sign
            </button>
            {onDecline ? (
              <button
                type="button"
                className="ml-3 text-sm text-m-text-muted underline"
                onClick={function () {
                  onDecline();
                }}
              >
                Customer declined all options
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
