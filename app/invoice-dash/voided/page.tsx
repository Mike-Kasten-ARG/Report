"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import ChartContainer from "../../components/ChartContainer";
import { useDrillMenu } from "../../components/ContextMenu";
import KPICard from "../../components/KPICard";
import { compactCount, compactMoney, FilterSearchSelect } from "../../components/OpenOrderControls";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function pctLabel(rate: any) {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return (rate * 100).toFixed(1) + "%";
}

function kpiMoney(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

export default function VoidedOrdersPage() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { go } = useDrillMenu();
  const customer = searchParams.get("customer") || "";
  const params = new URLSearchParams(base.suffix.startsWith("?") ? base.suffix.slice(1) : base.suffix);
  if (customer) params.set("customer", customer);
  else params.delete("customer");
  const suffix = params.toString() ? "?" + params.toString() : "";
  const hrefSuffix = suffix;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setCustomer = useCallback(
    (value: string) => {
      const next = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") next.delete("customer");
      else next.set("customer", value);
      const qs = next.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/invoice/voided" + suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">Voided Orders</h1>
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
  const topCustomers = data?.topCustomers || [];
  const topSalesmen = data?.topSalesmen || [];
  const monthly = data?.monthly || [];
  const attentionItems = [];
  for (let i = 0; i < attention.length; i++) {
    const row = attention[i];
    const next = new URLSearchParams(hrefSuffix.startsWith("?") ? hrefSuffix.slice(1) : hrefSuffix);
    if (row.customer) next.set("customer", row.customer);
    if (row.salesman) next.set("salesman", row.salesman);
    const qs = next.toString();
    const href = qs ? pathname + "?" + qs : pathname;
    attentionItems.push(
      <li key={row.id}>
        <Link href={href} className="flex items-start justify-between gap-3 py-3 hover:bg-white/5 -mx-2 px-2 rounded">
          <div>
            <p className="text-white text-sm font-medium">{row.title}</p>
            <p className="text-xs text-m-text-muted mt-1">{row.detail}</p>
          </div>
          <span className="text-[11px] text-m-accent whitespace-nowrap mt-0.5">Open →</span>
        </Link>
      </li>
    );
  }
  const attentionBody = !attention.length ? (
    <p className="text-sm text-m-text-muted">No customers or salespeople with rising voided $ vs the prior period.</p>
  ) : (
    <ul className="divide-y divide-m-border">{attentionItems}</ul>
  );
  const monthlyBody = !monthly.length ? (
    <p className="text-sm text-m-text-muted">No monthly voided activity for this filter.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
        <XAxis dataKey="yearmonth" tick={TICK} />
        <YAxis tick={TICK} tickFormatter={(v: any) => compactMoney(Number(v))} />
        <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
        <Legend />
        <Bar dataKey="current" name="Voided $" fill="#c2185b" radius={[4, 4, 0, 0]} />
        <Bar dataKey="prior" name="Prior year" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
  const customerBody = !topCustomers.length ? (
    <p className="text-sm text-m-text-muted">No voided dollars by customer.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={topCustomers}
        layout="vertical"
        margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
        onClick={(e: any) => {
          const payload =
            e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload ? e.activePayload[0].payload : null;
          if (payload && payload.custNum) go({ metric: "voided", voided: "1", cust: String(payload.custNum) });
          else if (payload && payload.label) setCustomer(String(payload.label));
        }}
      >
        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
        <XAxis type="number" tick={TICK} tickFormatter={(v: any) => compactMoney(Number(v))} />
        <YAxis type="category" dataKey="label" tick={TICK} width={110} interval={0} />
        <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
        <Bar dataKey="value" name="Voided $" fill="#c2185b" radius={[0, 4, 4, 0]} cursor="pointer" />
      </BarChart>
    </ResponsiveContainer>
  );
  const salesmanBody = !topSalesmen.length ? (
    <p className="text-sm text-m-text-muted">No voided dollars by salesperson.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={topSalesmen}
        layout="vertical"
        margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
        onClick={(e: any) => {
          const label =
            e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
              ? e.activePayload[0].payload.label
              : "";
          if (label) go({ metric: "voided", voided: "1", salesman: String(label) });
        }}
      >
        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
        <XAxis type="number" tick={TICK} tickFormatter={(v: any) => compactMoney(Number(v))} />
        <YAxis type="category" dataKey="label" tick={TICK} width={110} interval={0} />
        <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
        <Bar dataKey="value" name="Voided $" fill="#7dd3fc" radius={[0, 4, 4, 0]} cursor="pointer" />
      </BarChart>
    </ResponsiveContainer>
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Voided Orders</h1>
        <FilterSearchSelect
          title="Customer"
          value={customer}
          options={catalogs.customers || []}
          allLabel="All customers"
          searchPlaceholder="Search customers"
          onChange={setCustomer}
        />
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        As of {windows.asOf || "—"}. Voided orders are invoices whose number ends in V, for example 262433V. Sidebar year / month / salesman / branch apply.
      </p>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <KPICard
          title="Voided $"
          value={kpiMoney(kpis.voidedMdse)}
          trend={kpis.mdseTrend}
          trendUp={kpis.mdseTrendUp}
          subtitle="Merchandise on invoices ending in V"
          drilldown={{ metric: "voided", voided: "1" }}
        />
        <KPICard
          title="% of merchandise"
          value={pctLabel(kpis.pctOfMdse)}
          subtitle="Vs all invoices in this filter"
          drilldown={{ metric: "voided", voided: "1" }}
        />
        <KPICard
          title="Voided invoices"
          value={kpiCount(kpis.voidedCount)}
          trend={kpis.countTrend}
          trendUp={kpis.countTrendUp}
          subtitle="Invoice # ending in V"
          drilldown={{ metric: "voided", voided: "1" }}
        />
        <KPICard
          title="Customers"
          value={kpiCount(kpis.customers)}
          subtitle={pctLabel(kpis.pctOfInvoices) + " of invoices"}
          drilldown={{ metric: "customers", voided: "1" }}
        />
        <KPICard
          title="Voided GP $"
          value={kpiMoney(kpis.voidedGp)}
          subtitle={(kpis.gpPct || 0) + "% of voided merchandise"}
          drilldown={{ metric: "voided", voided: "1" }}
        />
        <KPICard
          title="All merchandise $"
          value={kpiMoney(kpis.allMdse)}
          subtitle="Every invoice in this filter"
          drilldown={{ metric: "totalRevenue" }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-8">
        <div className="xl:col-span-8">
          <ChartContainer title="Voided $ vs prior year (last 12 months)">
            <div className="h-72">{monthlyBody}</div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-4">
          <div className="bg-m-card rounded-lg p-5 border border-m-border h-full">
            <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">Needs attention</p>
            {attentionBody}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartContainer title="Top customers by voided $">
          <div className="h-56">{customerBody}</div>
        </ChartContainer>
        <ChartContainer title="Top salespeople by voided $">
          <div className="h-56">{salesmanBody}</div>
        </ChartContainer>
      </div>
    </div>
  );
}
