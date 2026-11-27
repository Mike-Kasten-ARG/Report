"use client";

import Link from "next/link";
import { ESTIMATE_STATUS_LABELS, formatInvoiceNumber, type EstimateStatus } from "../../../lib/service/types";
import { formatMoney, type JobMoneyDto } from "../../../lib/service/jobsModel";
import { serviceInvoiceHref } from "../../../lib/service/routes";

function estimateLabel(status: string): string {
  const key = status as EstimateStatus;
  return ESTIMATE_STATUS_LABELS[key] || status;
}

export default function JobMoneyCard({ money }: { money: JobMoneyDto }) {
  const labels = money.estimates.map(function (e) {
    return estimateLabel(e.status);
  });
  const estimatesText = labels.length ? labels.join(", ") : "None yet";
  return (
    <section className="rounded-xl border border-m-border bg-m-card p-4">
      <h2 className="text-[15px] font-semibold text-m-text">Money</h2>
      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-m-text-muted">Estimates</dt>
          <dd className="text-m-text">{estimatesText}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-m-text-muted">Sold</dt>
          <dd className="text-m-text">{formatMoney(money.soldTotal)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-m-text-muted">Invoice</dt>
          <dd className="text-m-text">
            {money.invoice ? (
              <Link href={serviceInvoiceHref(money.invoice.id)} className="text-m-accent underline">
                {formatInvoiceNumber(money.invoice.number)}
              </Link>
            ) : (
              "—"
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
