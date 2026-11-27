"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import PickOneTenantNotice from "../../components/PickOneTenantNotice";
import { EstimateStatusChip } from "../../components/service/chips";
import ServiceDChrome from "../../components/service/ServiceDChrome";
import { formatMoney, type EstimateListRow } from "../../lib/service/_d_contract_shims";
import { isPickOneTenantError } from "../../lib/tenantScopeConstants";
import { fixtureEstimateList } from "../../lib/service/_d_fixtures";

function EstimatesPageInner() {
  const [rows, setRows] = useState<EstimateListRow[]>([]);
  const [pickOne, setPickOne] = useState(false);
  const search = useSearchParams();
  const fixture = search.get("fixture") === "1";

  useEffect(function () {
    if (fixture) {
      setRows(fixtureEstimateList());
      return;
    }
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
  }, [fixture]);

  if (pickOne) {
    return (
      <ServiceDChrome active="estimates" title="Estimates">
        <PickOneTenantNotice title="Estimates" />
      </ServiceDChrome>
    );
  }

  return (
    <ServiceDChrome active="estimates" title="Estimates">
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
    </ServiceDChrome>
  );
}

export default function EstimatesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-m-text-muted">Loading estimates…</p>}>
      <EstimatesPageInner />
    </Suspense>
  );
}
