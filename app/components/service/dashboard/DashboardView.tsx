"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatMoney, formatNumber } from "../../../lib/format/display";
import { apiUiErrorText, PUBLIC_UI_ERROR_MESSAGE } from "../../../lib/http/publicErrorMessage";
import { formatLongDateInZone, formatTimeInZone } from "../../../lib/service/calendar";
import {
  SERVICE_DASHBOARD_API,
  SERVICE_DISPATCH_HREF,
  serviceDispatchHref,
  serviceJobHref,
} from "../../../lib/service/routes";
import { formatEstimateNumber, formatJobNumber, type ServiceDashboard } from "../../../lib/service/types";
import { EstimateStatusChip, JobStatusChip, TechChip } from "../StatusChip";

function money(n: number) {
  return formatMoney(n, { digits: 2, empty: "$0.00" });
}

export default function DashboardView() {
  const [date, setDate] = useState("");
  const [data, setData] = useState<ServiceDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async function (nextDate?: string) {
    setLoading(true);
    setError(null);
    const qs = nextDate ? "?date=" + encodeURIComponent(nextDate) : "";
    try {
      const res = await fetch(SERVICE_DASHBOARD_API + qs);
      const body = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) {
        setData(null);
        setError(apiUiErrorText(body.error || body, res.status));
        return;
      }
      setData(body as ServiceDashboard);
      if (body && body.date) setDate(String(body.date));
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

  const tiles = data ? data.tiles : null;

  return (
    <div data-testid="service-dashboard">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-m-text">Dashboard</h1>
          <p className="mt-1 text-sm text-m-text-muted">
            {data ? formatLongDateInZone(data.date, data.timezone) : "Today’s jobs, estimates and invoices."}
          </p>
        </div>
        <label className="text-sm text-m-text-muted">
          Date
          <input
            type="date"
            className="ui-input ml-2"
            value={date}
            onChange={function (e) {
              const v = e.target.value;
              setDate(v);
              load(v);
            }}
          />
        </label>
      </div>

      {error ? (
        <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-100" role="alert">
          {error}
        </p>
      ) : null}

      <section aria-label="Service KPIs" className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi
          title="Today's jobs"
          value={tiles ? formatNumber(tiles.jobsOnBoard.count) : loading ? "…" : "0"}
          subtitle={
            tiles
              ? tiles.jobsOnBoard.done + " done, " + tiles.jobsOnBoard.unassigned + " unassigned"
              : "Jobs with a start time"
          }
        />
        <Kpi
          title="Sold today"
          value={tiles ? money(tiles.soldToday.total) : loading ? "…" : money(0)}
          subtitle={tiles ? tiles.soldToday.count + " estimates approved" : "Signed this day"}
        />
        <Kpi
          title="Open estimates"
          value={tiles ? money(tiles.openEstimates.total) : loading ? "…" : money(0)}
          subtitle={tiles ? tiles.openEstimates.count + " waiting on a decision" : "Draft and presented"}
        />
        <Kpi
          title="Unpaid invoices"
          value={tiles ? money(tiles.unpaidInvoices.total) : loading ? "…" : money(0)}
          subtitle={
            tiles
              ? tiles.unpaidInvoices.count +
                " invoices · avg ticket " +
                money(tiles.unpaidInvoices.avgTicket) +
                " MTD"
              : "Balance due"
          }
        />
        <Kpi
          title="Revenue MTD"
          value={tiles ? money(tiles.revenueMtd.invoiced) : loading ? "…" : money(0)}
          subtitle={tiles ? "collected " + money(tiles.revenueMtd.collected) : "This calendar month"}
        />
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="ui-card xl:col-span-2 p-4" aria-label="Today's schedule">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-m-text">Today's schedule</h2>
            <Link href={data ? serviceDispatchHref(data.date) : SERVICE_DISPATCH_HREF} className="ui-btn px-3 text-xs">
              Open dispatch
            </Link>
          </div>
          {data && data.schedule.length ? (
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-m-text-muted">
                <tr>
                  <th className="py-2 pr-2 font-medium">Time</th>
                  <th className="py-2 pr-2 font-medium">Job</th>
                  <th className="py-2 pr-2 font-medium">Tech</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.schedule.map(function (row) {
                  return (
                    <tr key={row.jobId} className="border-t border-m-border/70">
                      <td className="py-2 pr-2 tabular-nums text-m-text">
                        {formatTimeInZone(row.scheduledStart, data.timezone)}
                      </td>
                      <td className="py-2 pr-2">
                        <Link
                          href={serviceJobHref(row.jobId)}
                          /* N3: Light is navy for AA on every scheme, not the scheme accent. N4: magenta Dark override in globals.css. */
                          className="service-job-link font-medium text-blue-800 hover:underline dark:text-m-accent"
                        >
                          {formatJobNumber(row.number)} {row.customerName}
                        </Link>
                        <p className="text-xs text-m-text-muted">{row.summary}</p>
                      </td>
                      <td className="py-2 pr-2">
                        <TechChip name={row.technicianName} initials={row.technicianInitials} hue={row.technicianHue} />
                      </td>
                      <td className="py-2">
                        <JobStatusChip status={row.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-m-text-muted">{loading ? "Loading…" : "No jobs on the board for this day."}</p>
          )}
        </section>

        <div className="flex flex-col gap-4">
          <section className="ui-card p-4" aria-label="Estimates waiting on a decision">
            <h2 className="mb-3 text-base font-semibold text-m-text">Estimates waiting on a decision</h2>
            {data && data.waitingEstimates.length ? (
              <ul className="space-y-2">
                {data.waitingEstimates.map(function (row) {
                  return (
                    <li key={row.estimateId}>
                      <Link
                        href={serviceJobHref(row.jobId, "estimates")}
                        className="block rounded-lg border border-m-border/60 px-3 py-2 hover:border-m-accent"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-m-text">{row.customerName}</span>
                          <EstimateStatusChip status={row.status} />
                        </div>
                        <p className="mt-0.5 text-xs text-m-text-muted">
                          {formatEstimateNumber(row.number)} · {row.name} · {row.optionCount} options ·{" "}
                          {money(row.minTotal)}
                          {row.maxTotal !== row.minTotal ? "–" + money(row.maxTotal) : ""}
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-m-text-muted">{loading ? "Loading…" : "Nothing waiting."}</p>
            )}
          </section>

          <section className="ui-card p-4" aria-label="Needs a tech">
            <h2 className="mb-3 text-base font-semibold text-m-text">Needs a tech</h2>
            {data && data.needsTech.length ? (
              <ul className="space-y-2">
                {data.needsTech.map(function (row) {
                  return (
                    <li key={row.jobId}>
                      <Link
                        href={serviceDispatchHref(date || undefined)}
                        className="block rounded-lg border border-m-border/60 px-3 py-2 hover:border-m-accent"
                      >
                        <p className="font-medium text-m-text">
                          {formatJobNumber(row.number)} {row.customerName}
                        </p>
                        <p className="text-xs text-m-text-muted">
                          {row.priority} · {row.durationHours} h · {row.summary}
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-m-text-muted">{loading ? "Loading…" : "Every job has a technician."}</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Kpi({ title, value, subtitle }: { title: string; value: string; subtitle: string }) {
  return (
    <div className="rounded-2xl border border-m-accent/35 bg-m-card/90 p-4">
      <p className="text-[11px] font-medium uppercase tracking-wider text-commentary">{title}</p>
      <p className="mt-1.5 text-xl font-semibold tracking-tight text-kpi-secondary sm:text-2xl">{value}</p>
      <p className="mt-1.5 text-xs leading-relaxed text-commentary">{subtitle}</p>
    </div>
  );
}
