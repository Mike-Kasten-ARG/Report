"use client";
// @ts-nocheck

import Link from "next/link";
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

function gradeChipClass(letter: string) {
  if (letter === "A" || letter === "B+" || letter === "B") return "bg-green-500/20 text-green-300 border-green-500/40";
  if (letter === "C+" || letter === "C") return "bg-yellow-500/20 text-yellow-200 border-yellow-500/40";
  return "bg-red-500/20 text-red-300 border-red-500/40";
}

function momLabel(mom: any, syncGapMonth: boolean) {
  if (mom == null || !Number.isFinite(Number(mom))) {
    return syncGapMonth ? "MoM n/a — books not synced" : "MoM n/a";
  }
  const n = Number(mom);
  const sign = n > 0 ? "+" : "";
  const arrow = n >= 0 ? "↑" : "↓";
  return arrow + " " + sign + n.toFixed(1) + " pts vs last month";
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
        <h1 className="text-2xl font-bold text-white mb-6">☕ Morning Briefing</h1>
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
  const momUp = Number(mom) >= 0;
  const momClass =
    mom == null || !Number.isFinite(Number(mom))
      ? "text-xs text-m-text-muted"
      : "text-sm font-medium " + (momUp ? "text-green-400" : "text-red-400");
  const yesterdaySub = data?.syncGapYesterday
    ? "Invoice extract looks behind — not a sales crash"
    : w.yesterday
      ? "Invoices on " + w.yesterday
      : "Prior calendar day";
  const mtdSub = data?.syncGapMonth
    ? "Month extract lag — ignored for exceptions"
    : w.mtdStart
      ? w.mtdStart + " → " + w.mtdEnd
      : "Month to date";
  const compare = [
    { name: "MTD", thisSpan: data?.mtd || 0, priorSpan: data?.lmtd || 0 },
    { name: "YTD", thisSpan: data?.ytd || 0, priorSpan: data?.lytd || 0 },
  ];
  const exceptionItems = [];
  for (let i = 0; i < exceptions.length; i++) {
    const row = exceptions[i];
    exceptionItems.push(
      <li key={row.id}>
        <Link
          href={row.href || "/executive-overview"}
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
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-1">☕ Morning Briefing</h1>
      <p className="text-sm text-m-text-muted mb-6">
        As of {w.asOf || "—"} · AR, AP, and inventory are current positions · sales follow sidebar year / month / salesman / branch
      </p>

      <div className="bg-m-card rounded-lg p-6 border border-[#c2185b]/40 mb-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-[#c2185b] font-semibold">☕ Morning Briefing</p>
            <p className="text-sm text-m-text-muted mt-2 italic">“{data?.question || "How healthy is my company?"}”</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={"inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold " + gradeChipClass(gradeLetter)}
              title={data?.gradeLabel || ""}
            >
              Sales {gradeLetter}
              {data?.gradeScore != null ? " · " + Number(data.gradeScore).toFixed(1) : ""}
            </span>
            <span className={momClass}>{momLabel(mom, !!data?.syncGapMonth)}</span>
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
          <ul className="divide-y divide-m-border">{exceptionItems}</ul>
        )}
      </div>

      <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Position</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <Link href={hrefs.arOpen || "/ar-ap-dash/open"} className="block">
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
        <Link href={hrefs.apOpen || "/ar-ap-dash/ap-open"} className="block">
          <KPICard
            title="Current AP"
            value={compactMoney(data?.ap || 0)}
            subtitle={data?.apOverdue ? compactMoney(data.apOverdue) + " overdue" : "Open payables"}
          />
        </Link>
        <Link href={hrefs.inventoryValue || "/inventory-dash/value"} className="block">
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
          subtitle={yesterdaySub}
        />
        <KPICard
          title="MTD"
          value={compactMoney(data?.mtd || 0)}
          trend={trendText(data?.mtdVsLmtdPct, "LMTD")}
          trendUp={(data?.mtdVsLmtdPct || 0) >= 0}
          subtitle={mtdSub}
        />
        <KPICard title="LMTD" value={compactMoney(data?.lmtd || 0)} subtitle={w.lmtdStart ? w.lmtdStart + " → " + w.lmtdEnd : "Last month to date"} />
        <Link href={hrefs.invoiceOverview || "/invoice-dash/overview"} className="block">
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
