"use client";
// @ts-nocheck

import { useEffect, useState } from "react";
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
import ChartContainer from "../components/ChartContainer";
import KPICard from "../components/KPICard";
import { compactMoney } from "../components/OpenOrderControls";
import { fmtPct } from "../lib/glFormat";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function trendText(pct: number, vs: string) {
  if (pct == null || !Number.isFinite(pct)) return undefined;
  const rounded = Math.round(pct * 1000) / 10;
  return (rounded >= 0 ? "+" : "") + rounded + "% vs " + vs;
}

export default function ExecutiveOverviewPage() {
  const query = useInvoiceQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/executive-overview" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">Executive Overview</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const w = data?.windows || {};
  const compare = [
    { name: "MTD", thisSpan: data?.mtd || 0, priorSpan: data?.lmtd || 0 },
    { name: "YTD", thisSpan: data?.ytd || 0, priorSpan: data?.lytd || 0 },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-1">Executive Overview</h1>
      <p className="text-sm text-m-text-muted mb-6">
        As of {w.asOf || "—"} · AR, AP, and inventory are current positions · sales follow sidebar year / month / salesman / branch
      </p>

      <div className="bg-m-card rounded-lg p-6 border border-[#c2185b]/40 mb-8">
        <p className="text-[11px] uppercase tracking-widest text-[#c2185b] font-semibold">Mike Says</p>
        <p className="text-sm text-m-text-muted mt-2 italic">“{data?.question || "How healthy is my company?"}”</p>
        <p className="text-white text-base leading-relaxed mt-4 whitespace-pre-wrap">
          {data?.mikeSays || "Mike is still looking at the books."}
        </p>
        {data?.mikeSource === "rules" ? (
          <p className="text-[10px] text-m-text-muted mt-3">Rule-based read while Ask Mike credentials are unavailable.</p>
        ) : null}
      </div>

      <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Position</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard
          title="Current AR"
          value={compactMoney(data?.ar || 0)}
          subtitle={
            data?.ar
              ? compactMoney(data.arOverdue || 0) + " overdue (" + fmtPct(data.arOverduePct) + ")"
              : "Open receivables"
          }
        />
        <KPICard
          title="Current AP"
          value={compactMoney(data?.ap || 0)}
          subtitle={data?.apOverdue ? compactMoney(data.apOverdue) + " overdue" : "Open payables"}
        />
        <KPICard title="Inventory value" value={compactMoney(data?.inventoryValue || 0)} subtitle="On-hand stock value across warehouses" />
        <KPICard
          title="AR + Inv − AP"
          value={compactMoney(data?.workingCapital || 0)}
          subtitle="Rough working capital from the three ledgers"
        />
      </div>

      <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Sales</h2>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard
          title="Yesterday"
          value={compactMoney(data?.yesterday || 0)}
          subtitle={w.yesterday ? "Invoices on " + w.yesterday : "Prior calendar day"}
        />
        <KPICard
          title="MTD"
          value={compactMoney(data?.mtd || 0)}
          trend={trendText(data?.mtdVsLmtdPct, "LMTD")}
          trendUp={(data?.mtdVsLmtdPct || 0) >= 0}
          subtitle={w.mtdStart ? w.mtdStart + " → " + w.mtdEnd : "Month to date"}
        />
        <KPICard title="LMTD" value={compactMoney(data?.lmtd || 0)} subtitle={w.lmtdStart ? w.lmtdStart + " → " + w.lmtdEnd : "Last month to date"} />
        <KPICard
          title="YTD"
          value={compactMoney(data?.ytd || 0)}
          trend={trendText(data?.ytdVsLytdPct, "LYTD")}
          trendUp={(data?.ytdVsLytdPct || 0) >= 0}
          subtitle={w.ytdStart ? w.ytdStart + " → " + w.ytdEnd : "Year to date"}
        />
        <KPICard title="LYTD" value={compactMoney(data?.lytd || 0)} subtitle={w.lytdStart ? w.lytdStart + " → " + w.lytdEnd : "Last year to date"} />
      </div>

      <ChartContainer title="This span vs prior span">
        <p className="text-[10px] text-m-text-muted mb-2">MTD vs last-month-to-date · YTD vs last-year-to-date</p>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={compare} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={TICK} />
              <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
              <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
              <Legend />
              <Bar dataKey="thisSpan" name="This span" fill="#c2185b" radius={[4, 4, 0, 0]} />
              <Bar dataKey="priorSpan" name="Prior span" fill="#6d2b78" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartContainer>
    </div>
  );
}
