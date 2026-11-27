"use client";

import { useEffect, useState } from "react";
import PickOneTenantNotice from "../../components/PickOneTenantNotice";
import { EstimateStatusChip } from "../../components/service/chips";
import ServiceDChrome from "../../components/service/ServiceDChrome";
import {
  serviceEstimatePresentHref,
  serviceEstimatePrintHref,
  serviceJobHref,
} from "../../lib/service/routes";
import { formatCount, formatMoney, type EstimateListRow } from "../../lib/service/dView";
import { isPickOneTenantError } from "../../lib/tenantScopeConstants";

function EstimateLinks({ row }: { row: EstimateListRow }) {
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {row.jobId ? (
        <a href={serviceJobHref(row.jobId)} className="text-m-accent hover:underline">
          Job{row.jobNumber != null ? " #" + row.jobNumber : ""}
        </a>
      ) : null}
      <a href={serviceEstimatePresentHref(row.id)} className="text-m-accent hover:underline">
        Present
      </a>
      <a href={serviceEstimatePrintHref(row.id)} className="text-m-accent hover:underline">
        Print
      </a>
    </p>
  );
}

export default function EstimatesPage() {
  const [rows, setRows] = useState<EstimateListRow[]>([]);
  const [pickOne, setPickOne] = useState(false);

  useEffect(function () {
    fetch("/api/service/estimates")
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
        setRows(packed.body.estimates || []);
      })
      .catch(function () {
        setRows([]);
      });
  }, []);

  if (pickOne) {
    return (
      <ServiceDChrome active="estimates" title="Estimates">
        <PickOneTenantNotice title="Estimates" />
      </ServiceDChrome>
    );
  }

  return (
    <ServiceDChrome active="estimates" title="Estimates">
      <p className="mb-4 text-sm text-m-text-muted">{formatCount(rows.length, "estimate", "estimates")}</p>
      <div className="space-y-3 md:hidden">
        {rows.map(function (row) {
          return (
            <article key={row.id} className="rounded-xl border border-m-border bg-m-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">EST-{row.number}</p>
                  <p className="text-xs text-m-text-muted">{row.name}</p>
                </div>
                <EstimateStatusChip status={row.status} />
              </div>
              <p className="mt-2 text-sm">{row.customerName}</p>
              <p className="text-sm tabular-nums">
                {row.soldTotal != null
                  ? "Sold " + formatMoney(row.soldTotal)
                  : row.rangeMin == null
                    ? "—"
                    : formatMoney(row.rangeMin, false) + " to " + formatMoney(row.rangeMax || 0, false)}
              </p>
              <EstimateLinks row={row} />
            </article>
          );
        })}
      </div>
      <div className="hidden rounded-xl border border-m-border bg-m-card md:block">
        <table className="w-full text-sm">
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
                    <p className="font-medium">EST-{row.number}</p>
                    <p className="text-xs text-m-text-muted">{row.name}</p>
                    <EstimateLinks row={row} />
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
    </ServiceDChrome>
  );
}
