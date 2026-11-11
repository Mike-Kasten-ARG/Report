"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "./ChartContainer";
import { DashPageSkeleton } from "./DashLoadStates";
import KPICard from "./KPICard";
import { formatDelta, formatMomValue } from "../lib/mom/format";
import { monthLabel } from "../lib/mom/clock";
import { formatDate } from "../lib/format/display";
import { LocalTimestamp } from "./LocalTimestamp";
import { combinedChartLabel } from "../lib/combinedChartLabel";
import { querySuffix } from "../lib/auth/tenantFilter";
import { AP_MOM_PAID_AMT_NOTE } from "../lib/apPaidAmounts";
import type { MomSection, MomSnapshotRow, MomTrendSeries, MomValueFormat } from "../lib/mom/types";
import { sectionTitle } from "../lib/mom/types";
import { useSelectedTenantId } from "../lib/useTenantScope";
import { PUBLIC_UI_ERROR_MESSAGE } from "../lib/http/publicErrorMessage";
import { PickOneOrFallback } from "./PickOneTenantNotice";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const SELECT_CLASS =
  "bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text focus:outline-none focus:border-m-accent min-w-[11rem]";

type DashboardResponse = {
  section: MomSection;
  currentMonthKey: string;
  selectedMonth: string;
  months: { monthKey: string; label: string; captured: boolean }[];
  selected: MomSnapshotRow | null;
  prior: MomSnapshotRow | null;
  trend: MomTrendSeries[];
  canBackfill: boolean;
  combined?: boolean;
  missingSnapshotTenants?: string[];
  access?: "rep_scoped" | "locked";
  lockReason?: string;
  error?: string;
};

function priorValue(prior: MomSnapshotRow | null, key: string): number | null {
  if (!prior || !prior.kpis || !prior.kpis.cards) return null;
  for (let i = 0; i < prior.kpis.cards.length; i++) {
    if (prior.kpis.cards[i].key === key) return prior.kpis.cards[i].value;
  }
  return null;
}

function axisFmt(format: MomValueFormat) {
  return function (value: any) {
    return formatMomValue(Number(value), format);
  };
}

export default function MomDashboard({ section, title }: { section: MomSection; title: string }) {
  const tenantId = useSelectedTenantId();
  const [month, setMonth] = useState("");
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load(nextMonth?: string) {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set("section", section);
    const useMonth = nextMonth != null ? nextMonth : month;
    if (useMonth) params.set("month", useMonth);
    fetch("/api/mom/snapshots" + querySuffix(params, tenantId || undefined))
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        if (d && d.error && !d.months) {
          setError(d.error);
        } else {
          setData(d);
          if (d && d.dbError) setError(String(d.dbError));
          else if (d && d.error) setError(d.error);
          if (!useMonth && d && d.selectedMonth) setMonth(d.selectedMonth);
        }
        setLoading(false);
      })
      .catch(function (err) {
        setError(err.message || "Failed to load MoM snapshots");
        setLoading(false);
      });
  }

  useEffect(
    function () {
      load(month);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [section, month, tenantId]
  );

  async function backfill() {
    setWorking(true);
    setError(null);
    try {
      const res = await fetch("/api/mom/snapshots" + querySuffix(new URLSearchParams({ section: section }), tenantId || undefined), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section: section }),
      });
      const body = await res.json();
      if (!res.ok || (body && body.error)) {
        setError((body && body.error) || "Capture failed");
      } else if (body && body.dashboard) {
        setData(body.dashboard);
        if (body.dashboard.selectedMonth) setMonth(body.dashboard.selectedMonth);
      }
    } catch (e: any) {
      setError(e && e.message ? e.message : "Capture failed");
    }
    setWorking(false);
  }

  const selected = data && data.selected;
  const prior = data && data.prior;
  const groups = useMemo(function () {
    const cards = (selected && selected.kpis && selected.kpis.cards) || [];
    const order: string[] = [];
    const map: Record<string, typeof cards> = {};
    for (let i = 0; i < cards.length; i++) {
      const group = cards[i].group || "KPIs";
      if (!map[group]) {
        map[group] = [];
        order.push(group);
      }
      map[group].push(cards[i]);
    }
    return order.map(function (name) {
      return { name: name, cards: map[name] };
    });
  }, [selected]);

  if (loading && !data) {
    return <DashPageSkeleton title="Month-over-month" kpis={4} charts={1} />;
  }

  const previewHref =
    selected && selected.hasPreview
      ? "/api/mom/snapshots/preview" +
        querySuffix(
          new URLSearchParams({ section: section, month: selected.monthKey }),
          tenantId || undefined
        )
      : "";

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <div>
          <h1 className="text-2xl font-bold text-white">{title}</h1>
          <p className="text-sm text-m-text-muted mt-1">
            Frozen {sectionTitle(section)} KPIs captured on the 1st after nightly sync. Prior months never recalculate.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
            Month
            <select
              className={SELECT_CLASS}
              value={month || (data && data.selectedMonth) || ""}
              onChange={function (e) {
                setMonth(e.target.value);
              }}
            >
              {(data && data.months ? data.months : []).map(function (row) {
                return (
                  <option key={row.monthKey} value={row.monthKey}>
                    {monthLabel(row.monthKey)}
                    {row.captured ? "" : " (no snapshot)"}
                  </option>
                );
              })}
            </select>
          </label>
          {data && data.canBackfill && !data.access ? (
            <button
              type="button"
              onClick={backfill}
              disabled={working}
              className="px-3 py-1.5 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
            >
              {working ? "Capturing…" : "Capture current as this month"}
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="mb-6">
          <PickOneOrFallback
            error={error}
            fallback={
              <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
                <p className="text-red-400 font-medium">MoM error</p>
                <p className="text-red-300 text-sm mt-1">{PUBLIC_UI_ERROR_MESSAGE}</p>
              </div>
            }
          />
        </div>
      ) : null}
      {section === "ap" ? (
        <div
          data-testid="ap-mom-paid-amt-note"
          className="mb-4 rounded-lg border border-amber-500/50 bg-amber-950/40 px-4 py-3 text-sm text-amber-100"
        >
          {AP_MOM_PAID_AMT_NOTE}
        </div>
      ) : null}
      {data && data.missingSnapshotTenants && data.missingSnapshotTenants.length ? (
        <div
          data-testid="mom-missing-tenants"
          role="alert"
          className="mb-4 rounded-lg border border-amber-500/50 bg-amber-950/40 px-4 py-3 text-sm font-medium text-amber-100"
        >
          Some tenants have no snapshot for this month:{" "}
          {data.missingSnapshotTenants
            .map(function (tag) {
              return String(tag || "").toUpperCase();
            })
            .join(", ")}
        </div>
      ) : null}

      {data && data.access === "locked" ? (
        <div className="bg-m-card border border-m-border rounded-lg p-4 mb-6">
          <p className="text-white font-medium">Locked</p>
          <p className="text-sm text-m-text-muted mt-1">
            {data.lockReason || "Not available for your access level"}
          </p>
        </div>
      ) : null}

      {!selected ? (
        <div className="bg-m-card border border-m-border rounded-lg p-6 mb-6">
          <p className="text-white font-medium mb-1">No snapshot for {monthLabel(month || (data && data.currentMonthKey) || "")}</p>
          <p className="text-sm text-m-text-muted">
            Auto-capture runs on the 1st (America/New_York) after the overnight load, and retries on the 2nd if day-1 was
            missed. Use <span className="text-white">Capture current as this month</span> to freeze live {sectionTitle(section)}{" "}
            KPIs as this month&apos;s snapshot.
          </p>
        </div>
      ) : (
        <>
          <p className="text-sm text-m-text-muted mb-6">
            {monthLabel(selected.monthKey)}
            {selected.asOf ? " · " + formatDate(selected.asOf) : ""}
            {" · "}
            {selected.captureKind === "backfill" ? "backfill" : "day-1 auto"}
            {" · captured "}
            <LocalTimestamp value={selected.capturedAt} />
          </p>

          {previewHref ? (
            <div className="mb-8 overflow-hidden rounded-lg border border-m-border bg-m-card">
              <img
                src={previewHref}
                alt={sectionTitle(section) + " " + monthLabel(selected.monthKey) + " dashboard preview"}
                className="w-full h-auto"
              />
            </div>
          ) : null}

          {groups.map(function (group) {
            return (
              <div key={group.name} className="mb-8">
                <h2 className="text-sm font-medium text-m-text-muted mb-3">{group.name}</h2>
                <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {group.cards.map(function (card) {
                    if (card.locked) {
                      return (
                        <KPICard
                          key={card.key}
                          title={card.label}
                          value="Locked"
                          subtitle={card.lockReason || "Not available for your access level"}
                        />
                      );
                    }
                    const prev = priorValue(prior || null, card.key);
                    const delta = formatDelta(card.value, prev, card.format);
                    const up = prev != null && card.value != null ? card.value >= prev : undefined;
                    return (
                      <KPICard
                        key={card.key}
                        title={card.label}
                        value={formatMomValue(card.value, card.format)}
                        trend={delta || undefined}
                        trendUp={up}
                        subtitle={prior ? "vs " + monthLabel(prior.monthKey) : "No prior month"}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}

          {selected.kpis.highlights && selected.kpis.highlights.length ? (
            <div className="mb-8">
              <h2 className="text-sm font-medium text-m-text-muted mb-3">
                {section === "inventory" ? "Shortage $ by vendor" : "Top overdue"}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                {selected.kpis.highlights.map(function (row) {
                  return (
                    <div key={(row.tenant || "") + ":" + row.name} className="bg-m-card rounded-lg p-4 border border-m-border">
                      <p className="text-sm text-m-text-muted truncate">{combinedChartLabel(row, row.name)}</p>
                      <p className="text-lg font-semibold text-white mt-1">{formatMomValue(row.value, row.format)}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      )}

      <h2 className="text-sm font-medium text-m-text-muted mb-3">Trend</h2>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {(data && data.trend ? data.trend : []).map(function (series) {
          const lockedSeries = (series.points || []).every(function (row) {
            return !!row.locked;
          });
          if (lockedSeries && series.points && series.points.length) {
            return (
              <ChartContainer key={series.key} title={series.label}>
                <p className="text-sm text-m-text-muted">Not available for your access level</p>
              </ChartContainer>
            );
          }
          const points = (series.points || [])
            .filter(function (row) {
              return !row.locked;
            })
            .map(function (row) {
              return { label: row.label, value: row.value };
            });
          return (
            <ChartContainer key={series.key} title={series.label}>
              {!points.length ? (
                <p className="text-sm text-m-text-muted">No snapshots yet.</p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={points} margin={{ top: 8, right: 16, left: 8, bottom: 4 }}>
                      <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                      <XAxis dataKey="label" tick={TICK} />
                      <YAxis tick={TICK} tickFormatter={axisFmt(series.format)} width={72} />
                      <Tooltip formatter={function (v: any) { return formatMomValue(Number(v), series.format); }} />
                      <Line type="monotone" dataKey="value" stroke="#c2185b" strokeWidth={2.25} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </ChartContainer>
          );
        })}
      </div>
    </div>
  );
}
