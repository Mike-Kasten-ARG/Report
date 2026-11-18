"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import ChartContainer from "../../components/ChartContainer";
import KPICard from "../../components/KPICard";
import { clip, compactCount, compactMoney, FilterSearchSelect } from "../../components/OpenOrderControls";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const SELF_COLOR = "#34d399";
const OTHER_COLOR = "#c084fc";

function labelInitials(label: string) {
  const match = String(label || "").match(/\(([^)]+)\)\s*$/);
  if (!match) return "";
  const code = match[1].trim();
  if (!code || code === "-") return "";
  return code;
}

function pctLabel(rate: number | null) {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return (rate * 100).toFixed(1) + "%";
}

function kpiMoney(value: number | null) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value: number | null) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

function statusClass(row: any) {
  if (!row.person && row.status === "enters-none") return "text-m-text-muted bg-white/5";
  if (row.status === "enters-all") return "text-emerald-300 bg-emerald-500/10";
  if (row.status === "enters-none") return "text-rose-300 bg-rose-500/10";
  if (row.status === "partial") return "text-amber-200 bg-amber-500/10";
  return "text-m-text-muted";
}

function statusLabel(row: any) {
  if (!row.person && row.status === "enters-none") return "Generic code";
  if (row.status === "enters-all") return "Enters all";
  if (row.status === "enters-none") return "Enters none";
  if (row.status === "partial") return "Partial";
  return "";
}

export default function WriterSalesPage() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const writer = searchParams.get("writer") || "";
  const params = new URLSearchParams(base.suffix.startsWith("?") ? base.suffix.slice(1) : base.suffix);
  if (writer) params.set("writer", writer);
  else params.delete("writer");
  const suffix = params.toString() ? "?" + params.toString() : "";
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setParam = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") next.delete(key);
      else next.set(key, value);
      const qs = next.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/invoice/writers" + suffix)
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
  }, [suffix]);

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
        <h1 className="text-2xl font-bold text-white mb-6">Writer / Salesman</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};
  const window = data?.window || {};
  const care = data?.care || {};
  const writers = data?.writers || [];
  const salesmen = data?.salesmen || [];
  const customers = data?.customers || [];
  const entersAll = data?.entersAll || [];
  const entersNone = data?.entersNone || [];
  const writerChart = writers.slice(0, 12).map((row: any) => ({
    label: clip(row.name, 18),
    writer: row.writerLabel,
    self: row.selfSales,
    other: row.otherSales,
  }));
  const salesmanByDollars = salesmen.slice().sort((a: any, b: any) => Math.abs(b.otherSales) - Math.abs(a.otherSales));
  const salesmanChart = salesmanByDollars.slice(0, 12).map((row: any) => ({
    label: clip(row.name + " (" + row.initials + ")", 18),
    salesman: row.initials,
    self: row.selfSales,
    other: row.otherSales,
  }));
  const salesmanOptions = catalogs.salesmen || [];
  const salesmanValue =
    salesmanOptions.filter(function (option: string) {
      return labelInitials(option).toLowerCase() === String(base.salesman || "").toLowerCase();
    })[0] || base.salesman;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Writer / Salesman</h1>
        <div className="flex flex-wrap items-end gap-3">
          <FilterSearchSelect
            title="Writer"
            value={writer}
            options={catalogs.writers || []}
            allLabel="All writers"
            searchPlaceholder="Search writers"
            onChange={(value) => setParam("writer", value)}
          />
          <FilterSearchSelect
            title="Salesman"
            value={salesmanValue}
            options={salesmanOptions}
            allLabel="All salesmen"
            searchPlaceholder="Search salesmen"
            onChange={(value) => setParam("salesman", labelInitials(value) || value)}
          />
        </div>
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        {window.startDate || "—"} to {window.endDate || "—"}. {data?.ruleNote}
      </p>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <KPICard title="Merchandise $" value={kpiMoney(kpis.sales)} subtitle="Invoice merchandise in this filter" />
        <KPICard title="Orders" value={kpiCount(kpis.orders)} subtitle="Invoice headers" />
        <KPICard
          title="Writer is the salesman"
          value={kpiMoney(kpis.selfSales)}
          subtitle={pctLabel(kpis.selfPct) + " · " + kpiCount(kpis.selfOrders) + " orders"}
        />
        <KPICard
          title="Generic writer"
          value={kpiMoney(kpis.otherSales)}
          subtitle={pctLabel(kpis.otherPct) + " · " + kpiCount(kpis.otherOrders) + " orders"}
        />
        <KPICard
          title="Enters all own orders"
          value={kpiCount(kpis.entersAllCount)}
          subtitle="People whose initials wrote every order"
        />
        <KPICard
          title="Enters none"
          value={kpiCount(kpis.entersNoneCount)}
          subtitle={kpiCount(kpis.partialCount) + " enter some · " + kpiCount(kpis.genericCount) + " generic codes"}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-8">
        <NameList
          title="Not entering their own orders"
          empty="Every salesman in this filter entered at least one of their own orders."
          rows={entersNone}
          metric="otherSales"
          metricLabel="Written by others"
          onPick={(code) => setParam("salesman", code)}
        />
        <NameList
          title="Entering all of their orders"
          empty="No salesman in this filter entered every one of their orders."
          rows={entersAll}
          metric="sales"
          metricLabel="Own book"
          onPick={(code) => setParam("salesman", code)}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Sales by writer">
          <StackedBars
            rows={writerChart}
            empty="No writers for this filter."
            onPick={(row) => {
              if (row && row.writer) setParam("writer", String(row.writer));
            }}
          />
        </ChartContainer>
        <ChartContainer title="Sales by salesman">
          <StackedBars
            rows={salesmanChart}
            empty="No salesmen for this filter."
            onPick={(row) => {
              if (row && row.salesman) setParam("salesman", String(row.salesman));
            }}
          />
        </ChartContainer>
      </div>

      <div className="mb-8">
        <ChartContainer title="Sales by writer — own orders vs generic">
          <PeopleTable
            rows={writers}
            nameHeader="Writer"
            onPick={(row) => setParam("writer", row.writerLabel)}
          />
        </ChartContainer>
      </div>

      <div className="mb-8">
        <ChartContainer title="Salesmen — who enters their own orders">
          <PeopleTable rows={salesmen} nameHeader="Salesman" onPick={(row) => setParam("salesman", row.initials)} showStatus />
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <CareCard title="Customers taken care of by the salesman" tone="self" bucket={care.salesman} />
        <CareCard title="Customers taken care of by a generic writer" tone="other" bucket={care.writer} />
      </div>

      <ChartContainer title="Top customers">
        <p className="text-[11px] text-m-text-muted mb-3">
          Top {customers.length} customers by merchandise $. Counts in the cards above include every customer in this filter.
          Taken care of by follows dollars, then order count.
        </p>
        {!customers.length ? (
          <p className="text-sm text-m-text-muted">No customers for this filter.</p>
        ) : (
          <div className="overflow-x-auto max-h-[32rem]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-m-card">
                <tr className="border-b border-m-border">
                  <th className="px-3 py-2 text-left text-m-text-muted font-medium">Customer</th>
                  <th className="px-3 py-2 text-right text-m-text-muted font-medium">Orders</th>
                  <th className="px-3 py-2 text-right text-m-text-muted font-medium">Sales $</th>
                  <th className="px-3 py-2 text-right text-m-text-muted font-medium">Salesman orders</th>
                  <th className="px-3 py-2 text-right text-m-text-muted font-medium">Salesman $</th>
                  <th className="px-3 py-2 text-right text-m-text-muted font-medium">Writer orders</th>
                  <th className="px-3 py-2 text-right text-m-text-muted font-medium">Writer $</th>
                  <th className="px-3 py-2 text-left text-m-text-muted font-medium">Taken care of by</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((row: any) => (
                  <tr key={row.custNum + "-" + row.customer} className="border-b border-m-border/60">
                    <td className="px-3 py-2 text-white">
                      {row.customer}
                      {row.custNum ? <span className="block text-[11px] text-m-text-muted">{row.custNum}</span> : null}
                    </td>
                    <td className="px-3 py-2 text-right text-m-text">{compactCount(row.orders)}</td>
                    <td className="px-3 py-2 text-right text-white">{compactMoney(row.sales)}</td>
                    <td className="px-3 py-2 text-right text-m-text">{compactCount(row.selfOrders)}</td>
                    <td className="px-3 py-2 text-right text-emerald-300">{compactMoney(row.selfSales)}</td>
                    <td className="px-3 py-2 text-right text-m-text">{compactCount(row.otherOrders)}</td>
                    <td className="px-3 py-2 text-right text-purple-300">{compactMoney(row.otherSales)}</td>
                    <td className="px-3 py-2 text-m-text">{row.careLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ChartContainer>
    </div>
  );
}

function CareCard({ title, tone, bucket }: { title: string; tone: "self" | "other"; bucket: any }) {
  const row = bucket || {};
  return (
    <div className="bg-m-card rounded-xl p-5 border border-m-border">
      <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">{title}</p>
      <p className={tone === "self" ? "text-2xl font-semibold text-emerald-300" : "text-2xl font-semibold text-purple-300"}>
        {kpiMoney(row.sales)}
      </p>
      <p className="text-sm text-m-text-muted mt-1">
        {kpiCount(row.customers)} customers · {kpiCount(row.orders)} orders
      </p>
    </div>
  );
}

function NameList({
  title,
  empty,
  rows,
  metric,
  metricLabel,
  onPick,
}: {
  title: string;
  empty: string;
  rows: any[];
  metric: "otherSales" | "sales";
  metricLabel: string;
  onPick: (name: string) => void;
}) {
  const shown = rows.slice(0, 8);
  return (
    <div className="bg-m-card rounded-xl p-5 border border-m-border h-full">
      <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">{title}</p>
      {!shown.length ? (
        <p className="text-sm text-m-text-muted">{empty}</p>
      ) : (
        <ul>
          {shown.map((row) => (
            <li key={row.initials + "-" + row.name} className="border-b border-m-border/60 last:border-0">
              <button
                type="button"
                onClick={() => onPick(row.initials)}
                className="w-full flex items-start justify-between gap-3 py-2.5 text-left hover:bg-white/5 rounded px-1"
              >
                <span>
                  <span className="block text-sm text-white font-medium">
                    {row.name} <span className="text-m-text-muted font-normal">({row.initials})</span>
                  </span>
                  <span className="block text-[11px] text-m-text-muted">{compactCount(row.orders)} orders</span>
                </span>
                <span className="text-right">
                  <span className="block text-sm text-white">{compactMoney(row[metric])}</span>
                  <span className="block text-[11px] text-m-text-muted">{metricLabel}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {rows.length > shown.length ? (
        <p className="text-[11px] text-m-text-muted mt-2">{rows.length - shown.length} more in the salesman table.</p>
      ) : null}
    </div>
  );
}

function StackedBars({ rows, empty, onPick }: { rows: any[]; empty: string; onPick: (row: any) => void }) {
  if (!rows.length) return <p className="text-sm text-m-text-muted">{empty}</p>;
  return (
    <div style={{ height: Math.max(280, rows.length * 28) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
          onClick={(e: any) => {
            const payload = e && e.activePayload && e.activePayload[0] ? e.activePayload[0].payload : null;
            if (payload) onPick(payload);
          }}
        >
          <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
          <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
          <YAxis type="category" dataKey="label" tick={TICK} width={120} interval={0} />
          <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
          <Legend />
          <Bar dataKey="self" name="Writer is the salesman" stackId="sales" fill={SELF_COLOR} cursor="pointer" />
          <Bar dataKey="other" name="Generic writer" stackId="sales" fill={OTHER_COLOR} radius={[0, 4, 4, 0]} cursor="pointer" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function PeopleTable({
  rows,
  nameHeader,
  onPick,
  showStatus,
}: {
  rows: any[];
  nameHeader: string;
  onPick: (row: any) => void;
  showStatus?: boolean;
}) {
  if (!rows.length) return <p className="text-sm text-m-text-muted">Nothing in this filter.</p>;
  return (
    <div className="overflow-x-auto max-h-[32rem]">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-m-card">
          <tr className="border-b border-m-border">
            <th className="px-3 py-2 text-left text-m-text-muted font-medium">{nameHeader}</th>
            <th className="px-3 py-2 text-left text-m-text-muted font-medium">Initials</th>
            <th className="px-3 py-2 text-right text-m-text-muted font-medium">Orders</th>
            <th className="px-3 py-2 text-right text-m-text-muted font-medium">Sales $</th>
            <th className="px-3 py-2 text-right text-m-text-muted font-medium">Own orders</th>
            <th className="px-3 py-2 text-right text-m-text-muted font-medium">Own $</th>
            <th className="px-3 py-2 text-right text-m-text-muted font-medium">Generic orders</th>
            <th className="px-3 py-2 text-right text-m-text-muted font-medium">Generic $</th>
            <th className="px-3 py-2 text-right text-m-text-muted font-medium">Own %</th>
            {showStatus ? <th className="px-3 py-2 text-left text-m-text-muted font-medium">Entering</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.initials + "-" + row.name} className="border-b border-m-border/60">
              <td className="px-3 py-2">
                <button type="button" onClick={() => onPick(row)} className="text-left text-white hover:text-m-accent">
                  {row.name}
                </button>
              </td>
              <td className="px-3 py-2 text-m-text">{row.initials}</td>
              <td className="px-3 py-2 text-right text-m-text">{compactCount(row.orders)}</td>
              <td className="px-3 py-2 text-right text-white">{compactMoney(row.sales)}</td>
              <td className="px-3 py-2 text-right text-m-text">{compactCount(row.selfOrders)}</td>
              <td className="px-3 py-2 text-right text-emerald-300">{compactMoney(row.selfSales)}</td>
              <td className="px-3 py-2 text-right text-m-text">{compactCount(row.otherOrders)}</td>
              <td className="px-3 py-2 text-right text-purple-300">{compactMoney(row.otherSales)}</td>
              <td className="px-3 py-2 text-right text-m-text">{pctLabel(row.selfPct)}</td>
              {showStatus ? (
                <td className="px-3 py-2">
                  <span className={"inline-block rounded px-2 py-0.5 text-[11px] " + statusClass(row)}>
                    {statusLabel(row)}
                  </span>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
