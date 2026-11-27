"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import JobEstimatesTab from "../../components/service/estimates/JobEstimatesTab";
import PresentView from "../../components/service/estimates/PresentView";
import JobInvoiceTab from "../../components/service/invoices/JobInvoiceTab";
import InvoiceDoc from "../../components/service/invoices/InvoiceDoc";
import RecordPayment from "../../components/service/invoices/RecordPayment";
import { EstimateStatusChip, InvoiceStatusChip } from "../../components/service/chips";
import ServiceDChrome from "../../components/service/ServiceDChrome";
import { serviceInvoiceHref } from "../../lib/service/routes";
import { formatMoney, type EstimateListRow, type InvoiceListRow } from "../../lib/service/dView";
import { fixtureEstimate, fixtureEstimateList, fixtureInvoice, fixtureInvoiceList, FIXTURE_SETTINGS } from "../../lib/service/_d_fixtures";

/**
 * Fixture-only screenshot surface. No live DB, no sign-in.
 * /service/preview?scene=estimates-list|job-estimates|present|invoices-list|invoice-detail|estimate-print|invoice-print
 */
function PreviewInner() {
  const params = useSearchParams();
  const scene = params.get("scene") || "estimates-list";

  if (scene === "estimates-list") {
    return (
      <ServiceDChrome overlay active="estimates" title="Estimates">
        <EstimatesTable rows={fixtureEstimateList()} />
      </ServiceDChrome>
    );
  }
  if (scene === "invoices-list") {
    return (
      <ServiceDChrome overlay active="invoices" title="Invoices">
        <InvoicesTable rows={fixtureInvoiceList()} />
      </ServiceDChrome>
    );
  }
  if (scene === "job-estimates") {
    return (
      <ServiceDChrome overlay active="jobs" title="Job #1042">
        <p className="mb-1 text-sm text-m-text-muted">Rosa Alvarez · 418 Birchwood Ln, Maple Grove</p>
        <h2 className="mb-4 text-2xl font-semibold">Job #1042 Repair</h2>
        <JobEstimatesTab jobId="job-1042" fixture />
      </ServiceDChrome>
    );
  }
  if (scene === "present") {
    return (
      <div className="fixed inset-0 z-50 overflow-auto">
        <PresentView estimate={fixtureEstimate("presented")} settings={FIXTURE_SETTINGS} />
      </div>
    );
  }
  if (scene === "invoice-detail") {
    const invoice = fixtureInvoice(true);
    return (
      <ServiceDChrome overlay active="invoices" title={"INV-" + invoice.number}>
        <p className="mb-3 text-sm text-m-text-muted">{invoice.customerName}</p>
        <InvoiceDoc invoice={invoice} />
        <RecordPayment invoice={invoice} />
      </ServiceDChrome>
    );
  }
  if (scene === "estimate-print") {
    return (
      <div className="fixed inset-0 z-50 overflow-auto bg-white">
        <PresentView estimate={fixtureEstimate("presented")} settings={FIXTURE_SETTINGS} print />
      </div>
    );
  }
  if (scene === "invoice-print") {
    return (
      <div className="fixed inset-0 z-50 overflow-auto bg-white p-6">
        <InvoiceDoc invoice={fixtureInvoice(true)} print />
      </div>
    );
  }
  if (scene === "job-invoice") {
    return (
      <ServiceDChrome overlay active="jobs" title="Job #1042">
        <p className="mb-1 text-sm text-m-text-muted">Rosa Alvarez · 418 Birchwood Ln, Maple Grove</p>
        <h2 className="mb-4 text-2xl font-semibold">Job #1042 Invoice</h2>
        <JobInvoiceTab jobId="job-1042" fixture />
      </ServiceDChrome>
    );
  }
  return (
    <ServiceDChrome overlay title="Preview">
      <p>Unknown scene</p>
    </ServiceDChrome>
  );
}

function EstimatesTable({ rows }: { rows: EstimateListRow[] }) {
  return (
    <>
      <p className="mb-4 text-sm text-m-text-muted">{rows.length} estimates</p>
      <div className="overflow-x-auto rounded-xl border border-m-border bg-m-card">
        <table className="min-w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-m-text-muted">
            <tr>
              <th className="px-4 py-3">Estimate</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Options</th>
              <th className="px-4 py-3">Range</th>
              <th className="px-4 py-3">Sold</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(function (row) {
              return (
                <tr key={row.id} className="border-t border-m-border/70">
                  <td className="px-4 py-3">
                    <a href={"/service/jobs/" + row.jobId} className="font-medium hover:underline">
                      EST-{row.number}
                    </a>
                    <p className="text-xs text-m-text-muted">{row.name}</p>
                  </td>
                  <td className="px-4 py-3">
                    {row.customerName}
                    <p className="text-xs text-m-text-muted">Job #{row.jobNumber}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {row.optionSummaries.map(function (o) {
                      return (
                        <p key={o.name}>
                          {o.name}: {o.mix}
                        </p>
                      );
                    })}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {row.rangeMin == null ? "—" : formatMoney(row.rangeMin, false) + " to " + formatMoney(row.rangeMax || 0, false)}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{row.soldTotal == null ? "—" : formatMoney(row.soldTotal)}</td>
                  <td className="px-4 py-3">
                    <EstimateStatusChip status={row.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function InvoicesTable({ rows }: { rows: InvoiceListRow[] }) {
  return (
    <>
      <p className="mb-4 text-sm text-m-text-muted">{rows.length} invoices</p>
      <div className="overflow-x-auto rounded-xl border border-m-border bg-m-card">
        <table className="min-w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-m-text-muted">
            <tr>
              <th className="px-4 py-3">Invoice</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(function (row) {
              return (
                <tr key={row.id} className="border-t border-m-border/70">
                  <td className="px-4 py-3">
                    <a href={serviceInvoiceHref(row.id)} className="font-medium hover:underline">
                      INV-{row.number}
                    </a>
                    {row.jobNumber != null ? <p className="text-xs text-m-text-muted">Job #{row.jobNumber}</p> : null}
                  </td>
                  <td className="px-4 py-3">{row.customerName}</td>
                  <td className="px-4 py-3">{row.invoiceDate}</td>
                  <td className="px-4 py-3 tabular-nums">{formatMoney(row.total)}</td>
                  <td className="px-4 py-3">
                    <InvoiceStatusChip status={row.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function ServiceDPreviewPage() {
  return (
    <Suspense fallback={<p className="p-6 text-m-text-muted">Loading preview…</p>}>
      <PreviewInner />
    </Suspense>
  );
}
