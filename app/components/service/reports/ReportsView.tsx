"use client";

import { useCallback, useEffect, useState } from "react";
import { formatMoney, formatNumber, formatPct } from "../../../lib/format/display";
import { apiUiErrorText, PUBLIC_UI_ERROR_MESSAGE } from "../../../lib/http/publicErrorMessage";
import { SERVICE_REPORTS_API } from "../../../lib/service/routes";
import type { ServiceRepairReplaceBucket, ServiceReports } from "../../../lib/service/types";

function money(n: number) {
  return formatMoney(n, { digits: 2, empty: "$0.00" });
}

export default function ReportsView() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<ServiceReports | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async function (nextFrom?: string, nextTo?: string) {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (nextFrom) params.set("from", nextFrom);
    if (nextTo) params.set("to", nextTo);
    const qs = params.toString() ? "?" + params.toString() : "";
    try {
      const res = await fetch(SERVICE_REPORTS_API + qs);
      const body = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) {
        setData(null);
        setError(apiUiErrorText(body.error || body, res.status));
        return;
      }
      const next = body as ServiceReports;
      setData(next);
      setFrom(next.from);
      setTo(next.to);
    } catch {
      setData(null);
      setError(PUBLIC_UI_ERROR_MESSAGE);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(function () {
    load();
  }, [load]);

  const rr = data ? data.repairVsReplace : null;

  return (
    <div data-testid="service-reports">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-m-text">Reports</h1>
          <p className="mt-1 text-sm text-m-text-muted">A first look. Repair vs replace, revenue, and close rate.</p>
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={function (e) {
            e.preventDefault();
            load(from, to);
          }}
        >
          <label className="text-sm text-m-text-muted">
            From
            <input
              type="date"
              className="ui-input ml-2"
              value={from}
              onChange={function (e) {
                setFrom(e.target.value);
              }}
            />
          </label>
          <label className="text-sm text-m-text-muted">
            To
            <input
              type="date"
              className="ui-input ml-2"
              value={to}
              onChange={function (e) {
                setTo(e.target.value);
              }}
            />
          </label>
          <button type="submit" className="ui-btn-primary px-3 text-sm">
            Apply
          </button>
        </form>
      </div>

      {error ? (
        <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-100" role="alert">
          {error}
        </p>
      ) : null}

      <section className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi title="Invoiced" value={data ? money(data.revenue.invoiced) : loading ? "…" : money(0)} subtitle={data ? data.revenue.invoiceCount + " invoices" : ""} />
        <Kpi title="Collected" value={data ? money(data.revenue.collected) : loading ? "…" : money(0)} subtitle="Payments in range" />
        <Kpi title="Avg ticket" value={data ? money(data.revenue.avgTicket) : loading ? "…" : money(0)} subtitle="Non-void invoices" />
        <Kpi
          title="Close rate"
          value={data ? formatPct(data.closeRate.rate, { alreadyPercent: true, digits: 1 }) : loading ? "…" : "0%"}
          subtitle={
            data
              ? data.closeRate.sold + " sold · " + data.closeRate.declined + " declined · " + data.closeRate.presented + " presented"
              : "Presented estimates"
          }
        />
      </section>

      <section className="ui-card mb-4 p-4" aria-label="Repair vs replace">
        <h2 className="mb-1 text-base font-semibold text-m-text">Repair vs replace</h2>
        <p className="mb-3 text-sm text-m-text-muted">Line counts and value before tax, from snapped assembly lines.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Bucket title="Whole-unit replacements quoted" bucket={rr ? rr.replacementsQuoted : null} />
          <Bucket title="Component repairs quoted" bucket={rr ? rr.repairsQuoted : null} />
          <Bucket title="Replacements sold" bucket={rr ? rr.replacementsSold : null} />
          <Bucket title="Repairs sold" bucket={rr ? rr.repairsSold : null} />
        </div>
      </section>

      <section className="ui-card p-4" aria-label="Revenue by technician">
        <h2 className="mb-3 text-base font-semibold text-m-text">Revenue by technician</h2>
        {data && data.revenueByTech.length ? (
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-m-text-muted">
              <tr>
                <th className="py-2 pr-2 font-medium">Technician</th>
                <th className="py-2 pr-2 font-medium">Jobs invoiced</th>
                <th className="py-2 font-medium">Invoiced</th>
              </tr>
            </thead>
            <tbody>
              {data.revenueByTech.map(function (row) {
                return (
                  <tr key={row.technicianId || "unassigned"} className="border-t border-m-border/70">
                    <td className="py-2 pr-2 text-m-text">{row.name}</td>
                    <td className="py-2 pr-2 tabular-nums">{formatNumber(row.jobs)}</td>
                    <td className="py-2 tabular-nums">{money(row.invoiced)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-m-text-muted">{loading ? "Loading…" : "No invoices in this range."}</p>
        )}
      </section>
    </div>
  );
}

function Kpi({ title, value, subtitle }: { title: string; value: string; subtitle: string }) {
  return (
    <div className="rounded-2xl border border-m-accent/35 bg-m-card/90 p-4">
      <p className="text-[11px] font-medium uppercase tracking-wider text-commentary">{title}</p>
      <p className="mt-1.5 text-xl font-semibold tracking-tight text-kpi-secondary sm:text-2xl">{value}</p>
      {subtitle ? <p className="mt-1.5 text-xs leading-relaxed text-commentary">{subtitle}</p> : null}
    </div>
  );
}

function Bucket({ title, bucket }: { title: string; bucket: ServiceRepairReplaceBucket | null }) {
  return (
    <div className="rounded-lg border border-m-border/70 p-3">
      <p className="text-xs uppercase tracking-wide text-m-text-muted">{title}</p>
      <p className="mt-1 text-lg font-semibold text-m-text">{bucket ? money(bucket.value) : "…"}</p>
      <p className="text-xs text-commentary">{bucket ? formatNumber(bucket.lines) + " lines" : ""}</p>
    </div>
  );
}
