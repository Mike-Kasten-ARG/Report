"use client";
// @ts-nocheck

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import KPICard from "../../components/KPICard";
import PurchasingFilters from "../../components/PurchasingFilters";
import { compactCount, compactMoney } from "../../components/OpenOrderControls";
import { usePurchasingQuery } from "../../lib/usePurchasingQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function pctLabel(rate) {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return (rate * 100).toFixed(1) + "%";
}

function kpiMoney(value) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

export default function PurchasingOverviewPage() {
  const query = usePurchasingQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/purchasing/overview" + query.suffix)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) setError(d.error);
        else setData(d);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [query.suffix]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Purchasing Overview</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};
  const windows = data?.windows || {};
  const attention = data?.needsAttention || [];
  const topVendors = data?.topVendors || [];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Purchasing Overview</h1>
        <PurchasingFilters
          vendors={catalogs.vendors || []}
          buyers={catalogs.buyers || []}
          warehouses={catalogs.warehouses || []}
          vendor={query.vendor}
          buyer={query.buyer}
          warehouse={query.warehouse}
        />
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        As of {windows.asOf || "—"}. Sidebar year/month drive YTD/MTD ordered and received. Branch applies; salesman is ignored.
      </p>
      {data?.ruleNote ? <p className="text-[11px] text-m-text-muted mb-6">{data.ruleNote}</p> : null}

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <KPICard
          title="Open POs"
          value={kpiCount(kpis.openPoCount)}
          subtitle="Still open on nte_po_h"
          drilldown={{ dash: "purchasing", metric: "poOpenCount" }}
        />
        <KPICard
          title="Open PO $"
          value={kpiMoney(kpis.openPoValue)}
          subtitle="open_value > 0 and/or status"
          drilldown={{ dash: "purchasing", metric: "poOpenValue" }}
        />
        <KPICard
          title={(data?.kpiLabel || "YTD") + " ordered"}
          value={kpiMoney(kpis.orderedValueYtd)}
          trend={kpis.orderedTrend}
          trendUp={kpis.orderedTrendUp}
          subtitle="PO date on nte_po_h"
          drilldown={{ dash: "purchasing", metric: "poOrderedYtd" }}
        />
        <KPICard
          title={(data?.kpiLabel || "YTD") + " received"}
          value={kpiMoney(kpis.receivedValueYtd)}
          trend={kpis.receivedTrend}
          trendUp={kpis.receivedTrendUp}
          subtitle="nte_po_receipts"
          drilldown={{ dash: "purchasing", metric: "poReceivedYtd" }}
        />
        <KPICard
          title="% lines complete"
          value={pctLabel(kpis.pctLinesComplete)}
          subtitle="From nte_po_d"
          drilldown={{ dash: "purchasing", metric: "poLinesComplete" }}
        />
        <KPICard
          title="Overdue open POs"
          value={kpiCount(kpis.overdueOpenPos)}
          valueClassName={kpis.overdueOpenPos ? "text-orange-400" : undefined}
          subtitle="Past request / est date"
          drilldown={{ dash: "purchasing", metric: "poOverdue", overdue: "1" }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-8">
        <div className="xl:col-span-8">
          <ChartContainer title="Ordered vs received (last 12 months)">
            <div className="h-72">
              {!(data?.monthly || []).length ? (
                <p className="text-sm text-m-text-muted">No monthly purchasing activity for this filter.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis dataKey="yearmonth" tick={TICK} />
                    <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                    <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
                    <Legend />
                    <Bar dataKey="ordered" name="Ordered" fill="#c2185b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="received" name="Received" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-4 space-y-6">
          <div className="bg-m-card rounded-lg p-5 border border-m-border">
            <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">Needs attention</p>
            {!attention.length ? (
              <p className="text-sm text-m-text-muted">Nothing flashing on open POs or receipts.</p>
            ) : (
              <ul className="divide-y divide-m-border">
                {attention.map((row: any) => (
                  <li key={row.id}>
                    <Link href={(row.href || "/purchasing-dash/late-inbound") + query.suffix} className="flex items-start justify-between gap-3 py-3 hover:bg-white/5 -mx-2 px-2 rounded">
                      <div>
                        <p className="text-white text-sm font-medium">{row.title}</p>
                        <p className="text-xs text-m-text-muted mt-1">{row.detail}</p>
                      </div>
                      <span className="text-[11px] text-[#c2185b] whitespace-nowrap mt-0.5">Open →</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <ChartContainer title="Top vendors by open $">
            <div className="h-56">
              {!topVendors.length ? (
                <p className="text-sm text-m-text-muted">No open vendor dollars.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topVendors} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                    <YAxis type="category" dataKey="label" tick={TICK} width={110} interval={0} />
                    <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
                    <Bar dataKey="value" name="Open $" fill="#c2185b" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </ChartContainer>
        </div>
      </div>
    </div>
  );
}
