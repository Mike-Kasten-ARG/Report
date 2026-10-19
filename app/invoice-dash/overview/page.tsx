"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CardError } from "../../components/chrome";
import { ChartSkeleton, DataTimestamp, KpiSkeletonGrid } from "../../components/DashLoadStates";
import KPICard from "../../components/KPICard";
import ChartContainer from "../../components/ChartContainer";
import CategoryBarChart from "../../components/charts/CategoryBarChart";
import ResponsiveBarStrip from "../../components/charts/ResponsiveBarStrip";
import TenantChartLegend from "../../components/charts/TenantChartLegend";
import { useDrillMenu } from "../../components/ContextMenu";
import { combinedChartFill, combinedSalesmanChartLabel, withRowTenant } from "../../lib/combinedChartLabel";
import { formatMoneyCompact, formatMoneyExact, formatMonth, formatNumber } from "../../lib/format/display";
import { invoiceSalesmanDrillValue } from "../../lib/salesmanFilterUi";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";
import ProductExclusionNote from "../../components/ProductExclusionNote";

function compactMoney(n: number) {
  return formatMoneyCompact(n, "$0");
}

function exactMoney(n: unknown) {
  return formatMoneyExact(n, "signed", "$0.00");
}

function SalesmanTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{combinedSalesmanChartLabel(row)}</p>
      <p className="text-m-accent">Sales: {exactMoney(Number(row.total) || 0)}</p>
      <p className="text-m-text-muted">Invoices: {formatNumber(row.count || 0)}</p>
      <p className="text-m-text-muted">Avg: {exactMoney(Number(row.avg) || 0)}</p>
    </div>
  );
}

export default function InvoiceOverview() {
  const { year, month, suffix, hrefSuffix } = useInvoiceQuery();
  const { go } = useDrillMenu();
  const [kpis, setKpis] = useState<any>(null);
  const [sales, setSales] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    setKpis(null);
    setSales([]);
    fetch(`/api/kpis${suffix}`, { signal: ac.signal })
      .then((r) => r.json())
      .then((k) => {
        if (ac.signal.aborted) return null;
        if (k?.error) {
          setError(k.error);
          setKpis(null);
          setLoading(false);
          return null;
        }
        setKpis(k);
        setLoading(false);
        return fetch(`/api/sales${suffix}`, { signal: ac.signal }).then((r) => r.json());
      })
      .then((s) => {
        if (ac.signal.aborted || s == null) return;
        if (s?.error) {
          setSales([]);
          return;
        }
        setSales(Array.isArray(s) ? s : s.data || []);
      })
      .catch((err) => {
        if (err && err.name === "AbortError") return;
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
    return () => ac.abort();
  }, [year, month, suffix]);

  if (error && !kpis)
    return (
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-kpi-primary mb-6">Invoice Dashboard</h1>
        <CardError error={error} />
      </div>
    );

  if (loading && !kpis)
    return (
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-kpi-primary mb-6">Invoice Dashboard</h1>
        <p className="text-sm text-m-text-muted mb-4" role="status">
          Reading the books… KPIs first.
        </p>
        <KpiSkeletonGrid count={5} colsClass="grid-cols-1 md:grid-cols-2 lg:grid-cols-5" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
          <ChartSkeleton />
          <ChartSkeleton />
        </div>
        <ChartSkeleton />
      </div>
    );

  const salesmanTrend = sales.slice(0, 10).map(function (s: any, i: number) {
    const name = combinedSalesmanChartLabel(s);
    const total = Number(s.total) || 0;
    const drillSalesman = invoiceSalesmanDrillValue(s);
    const color = combinedChartFill(s, "");
    return {
      key: name + "-" + i,
      label: name,
      value: total,
      valueLabel: compactMoney(total),
      title: name + " · " + exactMoney(total),
      color: color || undefined,
      tenantTag: s.tenantTag,
      drilldown: withRowTenant({ metric: "invoices", salesman: drillSalesman || name }, s),
    };
  });

  const monthly = (kpis?.monthlyRevenue || []).map(function (m: any, i: number) {
    const revenue = Number(m.revenue) || 0;
    return {
      key: String(m.month || i),
      label: formatMonth(m.month),
      value: revenue,
      title: formatMonth(m.month) + " · " + exactMoney(revenue),
      drilldown: { metric: "invoices", period: m.month },
    };
  });

  const salesmanRows = sales.map(function (s: any) {
    const label = combinedSalesmanChartLabel(s);
    return {
      salesman: s.salesman || s.label || "Unknown",
      label: label,
      slsmanCodes: s.slsmanCodes || s.slsman_codes,
      tenantTag: s.tenantTag,
      total: Number(s.total) || 0,
      count: Number(s.count) || 0,
      avg: Number(s.avg) || 0,
    };
  });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-semibold tracking-tight text-kpi-primary">Invoice Dashboard</h1>
        <Link href={"/invoice-dash/variance" + hrefSuffix} className="text-sm text-drill hover:text-white">
          Salesman &amp; customer variance
        </Link>
      </div>
      <ProductExclusionNote exclusions={kpis?.excludedTenants} className="text-[11px] leading-snug text-m-text-muted mb-2" />
      <DataTimestamp asOf={kpis?.asOf || kpis?.windows?.asOf} extra="Invoice books follow sidebar year / month" />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard
          title="Total Revenue"
          value={compactMoney(kpis?.totalRevenue)}
          exactValue={exactMoney(kpis?.totalRevenue)}
          trend={kpis?.revenueTrend}
          trendUp={kpis?.revenueTrendUp}
          trendTitle={kpis?.revenueTrendTitle}
          drilldown={{ metric: "totalRevenue" }}
          tone="primary"
        />
        <KPICard title="Invoice Count" value={formatNumber(kpis?.invoiceCount, { empty: "0" })} trend={kpis?.invoiceTrend} trendUp={kpis?.invoiceTrendUp} trendTitle={kpis?.invoiceTrendTitle} drilldown={{ metric: "invoiceCount" }} />
        <KPICard
          title="Avg Invoice Value"
          value={compactMoney(kpis?.avgInvoiceValue)}
          exactValue={exactMoney(kpis?.avgInvoiceValue)}
          drilldown={{ metric: "avgInvoiceValue" }}
        />
        <KPICard title="Active Customers" value={formatNumber(kpis?.activeCustomers, { empty: "0" })} drilldown={{ metric: "activeCustomers" }} />
        <KPICard title="Gross Profit %" value={kpis?.grossProfitPct ? kpis.grossProfitPct + "%" : "0%"} drilldown={{ metric: "grossProfit" }} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Sales Trend by Salesman">
          <ResponsiveBarStrip items={salesmanTrend} colorClass="bg-m-accent" empty="No salesman sales for this filter." />
          <TenantChartLegend rows={salesmanTrend} />
        </ChartContainer>
        <ChartContainer title="Monthly Revenue">
          <ResponsiveBarStrip items={monthly} empty="No monthly invoice data for this filter." />
        </ChartContainer>
      </div>
      <ChartContainer title="Sales by Salesman">
        <p className="text-[10px] text-m-text-muted px-2 mb-2">Click a bar for raw invoices · hover for count and average</p>
        <CategoryBarChart
          rows={salesmanRows}
          bars={[{ dataKey: "total", name: "Sales", fill: "#c2185b" }]}
          tickFormatter={compactMoney}
          tooltip={<SalesmanTooltip />}
          fillForRow={function (row) {
            return combinedChartFill(row, "#c2185b");
          }}
          onSelect={function (row) {
            const drillSalesman = invoiceSalesmanDrillValue(row);
            if (drillSalesman) go(withRowTenant({ metric: "invoices", salesman: drillSalesman }, row));
          }}
          empty="No salesman sales for this filter."
        />
        <TenantChartLegend rows={salesmanRows} />
      </ChartContainer>
    </div>
  );
}
