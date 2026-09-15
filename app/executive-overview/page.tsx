"use client";
// @ts-nocheck

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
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
import { dashHref } from "../lib/dashHref";
import { fmtPct } from "../lib/glFormat";
import { loadSalesScoreWeights, salesScoreWeightsQuery } from "../lib/salesScorecard";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function trendText(pct: number, vs: string) {
  if (pct == null || !Number.isFinite(pct)) return undefined;
  const rounded = Math.round(pct * 1000) / 10;
  return (rounded >= 0 ? "+" : "") + rounded + "% vs " + vs;
}

function gradeChipClass(letter: string) {
  if (letter === "A" || letter === "B+" || letter === "B") return "bg-green-500/20 text-green-300 border-green-500/40";
  if (letter === "C+" || letter === "C") return "bg-yellow-500/20 text-yellow-200 border-yellow-500/40";
  return "bg-red-500/20 text-red-300 border-red-500/40";
}

export default function ExecutiveOverviewPage() {
  const query = useInvoiceQuery();
  const [weights, setWeights] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    setWeights(loadSalesScoreWeights());
  }, []);

  const suffix = useMemo(() => {
    const params = new URLSearchParams();
    if (query.year) params.set("year", query.year);
    if (query.month) params.set("month", query.month);
    if (query.salesman) params.set("salesman", query.salesman);
    if (query.branch) params.set("branch", query.branch);
    if (weights) {
      const wq = salesScoreWeightsQuery(weights);
      const parts = wq.split("&");
      for (let i = 0; i < parts.length; i++) {
        const pair = parts[i].split("=");
        if (pair[0]) params.set(decodeURIComponent(pair[0]), decodeURIComponent(pair[1] || ""));
      }
    }
    const qs = params.toString();
    return qs ? "?" + qs : "";
  }, [query.year, query.month, query.salesman, query.branch, weights]);

  const filters = {
    year: query.year,
    month: query.month,
    salesman: query.salesman,
    branch: query.branch,
  };

  useEffect(() => {
    if (!weights) return;
    setLoading(true);
    setError(null);
    fetch("/api/executive-overview" + suffix)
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
  }, [suffix, weights]);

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
        <h1 className="text-2xl font-bold text-white mb-6">Morning Brief</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const w = data?.windows || {};
  const hrefs = data?.hrefs || {};
  const exceptions = data?.exceptions || [];
  const gradeLetter = data?.gradeLetter || "—";
  const mom = data?.momDelta;
  const compare = [
    { name: "MTD", thisSpan: data?.mtd || 0, priorSpan: data?.lmtd || 0 },
    { name: "YTD", thisSpan: data?.ytd || 0, priorSpan: data?.lytd || 0 },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-1">Morning Brief</h1>
      <p className="text-sm text-m-text-muted mb-6">
        As of {w.asOf || "—"} · AR, AP, and inventory are current positions · sales follow sidebar year / month /
        salesman / branch
      </p>

      <div className="bg-m-card rounded-lg p-6 border border-[#c2185b]/40 mb-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-[#c2185b] font-semibold">Morning Brief</p>
            <p className="text-sm text-m-text-muted mt-2 italic">“{data?.question || "How healthy is my company?"}”</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={
                "inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold " +
                gradeChipClass(gradeLetter)
              }
              title={data?.gradeLabel || ""}
            >
              Sales {gradeLetter}
              {data?.gradeScore != null ? " · " + Number(data.gradeScore).toFixed(1) : ""}
            </span>
            {mom == null || !Number.isFinite(Number(mom)) ? (
              <span className="text-xs text-m-text-muted">
                {data?.syncGapMonth ? "MoM n/a — books not synced" : "MoM n/a"}
              </span>
            ) : (
              <span className={"text-sm font-medium " + (Number(mom) >= 0 ? "text-green-400" : "text-red-400")}>
                {Number(mom) >= 0 ? "↑" : "↓"} {Number(mom) > 0 ? "+" : ""}
                {Number(mom).toFixed(1)} pts vs last month
              </span>
            )}
          </div>
        </div>
        <p className="text-white text-base leading-relaxed mt-4 whitespace-pre-wrap">
          {data?.mikeSays || "Mike is still looking at the books."}
        </p>
        {data?.mikeSource === "rules" ? (
          <p className="text-[10px] text-m-text-muted mt-3">Rule-based read while Ask Mike credentials are unavailable.</p>
        ) : null}
      </div>

      <div className="bg-m-card rounded-lg p-5 border border-m-border mb-8">
        <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">Needs attention</p>
        {!exceptions.length ? (
          <p className="text-sm text-m-text-muted">Nothing flashing on the exception list.</p>
        ) : (
          <ul className="divide-y divide-m-border">
            {exceptions.map(function (row) {
              const href = row.href || dashHref("/executive-overview", filters);
              return (
                <li key={row.id}>
                  <Link
                    href={href}
                    className="flex items-start justify-between gap-4 py-3 hover:bg-white/5 -mx-2 px-2 rounded"
                  >
                    <div>
                      <p className="text-white text-sm font-medium">{row.title}</p>
                      <p className="text-xs text-m-text-muted mt-1">{row.detail}</p>
                    </div>
                    <span className="text-[11px] text-[#c2185b] whitespace-nowrap mt-0.5">Open →</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Position</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <Link href={hrefs.arOpen || dashHref("/ar-ap-dash/open", filters)} className="block">
          <KPICard
            title="Current AR"
            value={compactMoney(data?.ar || 0)}
            subtitle={
              data?.ar
                ? compactMoney(data.arOverdue || 0) + " overdue (" + fmtPct(data.arOverduePct) + ")"
                : "Open receivables"
            }
          />
        </Link>
        <Link href={hrefs.apOpen || dashHref("/ar-ap-dash/ap-open", filters)} className="block">
          <KPICard
            title="Current AP"
            value={compactMoney(data?.ap || 0)}
            subtitle={data?.apOverdue ? compactMoney(data.apOverdue) + " overdue" : "Open payables"}
          />
        </Link>
        <Link href={hrefs.inventoryValue || dashHref("/inventory-dash/value", filters)} className="block">
          <KPICard
            title="Inventory value"
            value={compactMoney(data?.inventoryValue || 0)}
            subtitle="On-hand stock value across warehouses"
          />
        </Link>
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
          subtitle={
            data?.syncGapYesterday
              ? "Invoice extract looks behind — not a sales crash"
              : w.yesterday
                ? "Invoices on " + w.yesterday
                : "Prior calendar day"
          }
        />
        <KPICard
          title="MTD"
          value={compactMoney(data?.mtd || 0)}
          trend={trendText(data?.mtdVsLmtdPct, "LMTD")}
          trendUp={(data?.mtdVsLmtdPct || 0) >= 0}
          subtitle={
            data?.syncGapMonth
              ? "Month extract lag — ignored for exceptions"
              : w.mtdStart
                ? w.mtdStart + " → " + w.mtdEnd
                : "Month to date"
          }
        />
        <KPICard title="LMTD" value={compactMoney(data?.lmtd || 0)} subtitle={w.lmtdStart ? w.lmtdStart + " → " + w.lmtdEnd : "Last month to date"} />
        <Link href={hrefs.invoiceOverview || dashHref("/invoice-dash/overview", filters)} className="block">
          <KPICard
            title="YTD"
            value={compactMoney(data?.ytd || 0)}
            trend={trendText(data?.ytdVsLytdPct, "LYTD")}
            trendUp={(data?.ytdVsLytdPct || 0) >= 0}
            subtitle={w.ytdStart ? w.ytdStart + " → " + w.ytdEnd : "Year to date"}
          />
        </Link>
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

      <p className="text-[11px] text-m-text-muted mt-8">
        As of {w.asOf || "—"}
        {data?.syncGapYesterday || data?.syncGapMonth ? " · invoice extract lag on yesterday/MTD" : ""}
        {data?.gradeLetter ? " · sales grade " + data.gradeLetter : ""}
      </p>
    </div>
  );
}
