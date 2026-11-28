"use client";

import { useEffect, useState } from "react";
import PickOneTenantNotice from "../../components/PickOneTenantNotice";
import { InvoiceStatusChip } from "../../components/service/chips";
import ServiceDChrome from "../../components/service/ServiceDChrome";
import { serviceInvoiceHref, serviceJobHref } from "../../lib/service/routes";
import {
  formatCount,
  formatMoney,
  formatServiceLongDate,
  type InvoiceListRow,
} from "../../lib/service/dView";
import { isPickOneTenantError } from "../../lib/tenantScopeConstants";

export default function InvoicesPage() {
  const [rows, setRows] = useState<InvoiceListRow[]>([]);
  const [timezone, setTimezone] = useState("America/New_York");
  const [pickOne, setPickOne] = useState(false);

  useEffect(function () {
    fetch("/api/service/invoices")
      .then(function (res) {
        return res.json().then(function (body) {
          return { res: res, body: body };
        });
      })
      .then(function (packed) {
        if (packed.res.status === 400 && isPickOneTenantError(packed.body)) {
          setPickOne(true);
          return;
        }
        setRows(packed.body.invoices || []);
        if (packed.body.timezone) setTimezone(packed.body.timezone);
      })
      .catch(function () {
        setRows([]);
      });
  }, []);

  if (pickOne) {
    return (
      <ServiceDChrome active="invoices" title="Invoices">
        <PickOneTenantNotice title="Invoices" />
      </ServiceDChrome>
    );
  }

  return (
    <ServiceDChrome active="invoices" title="Invoices">
      <p className="mb-4 text-sm text-m-text-muted">{formatCount(rows.length, "invoice", "invoices")}</p>
      <div className="space-y-3 md:hidden">
        {rows.map(function (row) {
          return (
            <article key={row.id} className="rounded-xl border border-m-border bg-m-card p-4">
              <div className="flex items-start justify-between gap-3">
                <a href={serviceInvoiceHref(row.id)} className="font-medium hover:underline">
                  INV-{row.number}
                </a>
                <InvoiceStatusChip status={row.status} pendingSync={row.pendingSync} />
              </div>
              <p className="mt-2 text-sm">{row.customerName}</p>
              <p className="text-xs text-m-text-muted">{formatServiceLongDate(row.invoiceDate, timezone)}</p>
              <p className="text-sm tabular-nums">{formatMoney(row.total)}</p>
              {row.jobId ? (
                <a href={serviceJobHref(row.jobId)} className="mt-1 inline-block text-xs text-m-text underline">
                  Job{row.jobNumber != null ? " #" + row.jobNumber : ""}
                </a>
              ) : null}
            </article>
          );
        })}
      </div>
      <div className="hidden rounded-xl border border-m-border bg-m-card md:block">
        <table className="w-full text-sm">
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
                  <td className="px-4 py-3">{formatServiceLongDate(row.invoiceDate, timezone)}</td>
                  <td className="px-4 py-3 tabular-nums">{formatMoney(row.total)}</td>
                  <td className="px-4 py-3">
                    <InvoiceStatusChip status={row.status} pendingSync={row.pendingSync} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </ServiceDChrome>
  );
}
