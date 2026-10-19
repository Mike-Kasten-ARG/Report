"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import KPICard from "../../components/KPICard";
import TenantChartLegend from "../../components/charts/TenantChartLegend";
import { clipCombinedLabel, combinedChartLabel, combinedCustomerChartLabel, withRowTenant } from "../../lib/combinedChartLabel";
import {
  formatSeasonalInvoiceThisSeason,
  formatSeasonalSalesmanLabel,
  SEASONAL_SALESMAN_NOTE,
  showSeasonalSalesmanNote,
} from "../../lib/seasonalSalesmanLabel";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function money(n: number) {
  return "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function compactMoney(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(1) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(1) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function MoneyTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.name}</p>
      <p className="text-m-accent">{compactMoney(Number(row.dollars) || 0)} missed</p>
    </div>
  );
}

function PatternChart({ rows }: { rows: { name: string; label: string; dollars: number; predictedSales: number }[] }) {
  if (!rows.length) {
    return <p className="text-sm text-m-text-muted px-2 py-6">Nothing missed for this season.</p>;
  }
  return (
    <div style={{ height: Math.max(280, rows.length * 36) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
          <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
          <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
          <YAxis type="category" dataKey="label" tick={TICK} width={150} interval={0} />
          <Tooltip content={<MoneyTooltip />} cursor={{ fill: "rgba(194,24,91,0.12)" }} />
          <Bar dataKey="dollars" fill="#c2185b" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function SeasonalNoShowPage() {
  const { year, month, salesman, suffix } = useInvoiceQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/invoice/seasonal-no-show" + suffix)
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        if (body && body.error) {
          setError(String(body.error));
          setData(null);
        } else {
          setData(body);
        }
        setLoading(false);
      })
      .catch(function (err) {
        setError(err && err.message ? err.message : "Failed to fetch data");
        setLoading(false);
      });
  }, [year, month, suffix]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Seasonal patterns</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const summary = data && data.summary ? data.summary : {};
  const windowInfo = data && data.window ? data.window : {};
  const customers = (Array.isArray(data && data.customers) ? data.customers : []).map(function (row: any) {
    return Object.assign({}, row, {
      name: combinedCustomerChartLabel({ tenantTag: row.tenantTag, cust: row.customer, name: row.name }),
      salesman: formatSeasonalSalesmanLabel({
        code: row.salesmanCode,
        name: row.salesman,
        tenantTag: row.tenantTag,
      }),
    });
  });
  const products = Array.isArray(data && data.products) ? data.products : [];
  const seasonName = windowInfo.seasonName || "Season";
  const patternSeasons = Array.isArray(windowInfo.patternSeasons) ? windowInfo.patternSeasons : [];
  const showSalesmanNote = showSeasonalSalesmanNote({
    salesmanFilter: salesman,
    salesmanRestricted: data && data.salesmanScoped,
  });
  const customerBars = customers.slice(0, 12).map(function (row: any) {
    return {
      name: row.name,
      label: clipCombinedLabel(row.name, 24),
      dollars: Number(row.predictedSales) || 0,
      predictedSales: Number(row.predictedSales) || 0,
      tenantTag: row.tenantTag,
    };
  });
  const productBars = products.slice(0, 12).map(function (row: any) {
    const name = combinedChartLabel(
      row,
      row.description ? row.product + " · " + row.description : row.product
    );
    return {
      name: name,
      label: clipCombinedLabel(combinedChartLabel(row, row.product), 24),
      dollars: Number(row.predictedSales) || 0,
      predictedSales: Number(row.predictedSales) || 0,
      tenantTag: row.tenantTag,
    };
  });

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted mb-1">Season on this screen</p>
      <h1 className="text-3xl font-bold text-white mb-2">{seasonName}</h1>
      <p className="text-sm text-white mb-1">
        This season: {windowInfo.thisSeason || seasonName}
        {windowInfo.status === "open" ? " · open through the " + windowInfo.throughDay : ""}
        {windowInfo.status === "closed" ? " · month closed" : ""}
        {windowInfo.status === "not_started" ? " · has not started" : ""}
      </p>
      {patternSeasons.length ? (
        <p className="text-sm text-m-text-muted mb-2">
          Compared with:{" "}
          {patternSeasons
            .map(function (row: any) {
              return row.label;
            })
            .join(" · ")}
        </p>
      ) : null}
      <p className={"text-sm text-m-text-muted max-w-3xl " + (showSalesmanNote ? "mb-2" : "mb-6")}>
        {windowInfo.definition}
      </p>
      {showSalesmanNote ? (
        <p className="text-xs text-m-text-muted mb-6 max-w-3xl">{SEASONAL_SALESMAN_NOTE}</p>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard
          title="Customers missed"
          value={Number(summary.customerPredicted || 0).toLocaleString("en-US")}
          subtitle={"No " + seasonName + " invoice this season"}
        />
        <KPICard
          title="Customer $ missed"
          value={compactMoney(Number(summary.customerPredictedDollars) || 0)}
          subtitle={"Bought in both earlier " + seasonName + "s"}
        />
        <KPICard
          title="Products missed"
          value={Number(summary.productPredicted || 0).toLocaleString("en-US")}
          subtitle={"No " + seasonName + " invoice this season"}
        />
        <KPICard
          title="Product $ missed"
          value={compactMoney(Number(summary.productPredictedDollars) || 0)}
          subtitle={"Bought in both earlier " + seasonName + "s"}
        />
      </div>

      {windowInfo.status === "not_started" ? null : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
          <ChartContainer title={"Customers missed · " + seasonName}>
            <PatternChart rows={customerBars} />
            <TenantChartLegend rows={customerBars} />
          </ChartContainer>
          <ChartContainer title={"Products missed · " + seasonName}>
            <PatternChart rows={productBars} />
            <TenantChartLegend rows={productBars} />
          </ChartContainer>
        </div>
      )}

      <div className="bg-m-card rounded-lg p-5 border border-m-border mb-8">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">
          Customers missed
          {customers.length ? " · " + customers.length.toLocaleString("en-US") + " largest first" : ""}
        </h3>
        <DataTable
          columns={[
            { key: "name", label: "Account" },
            { key: "customer", label: "Number" },
            { key: "salesman", label: "Salesman" },
            { key: "branch", label: "Branch" },
            { key: "seasons", label: seasonName + " seasons" },
            { key: "predictedSales", label: "Missed $", format: (v: number) => money(v) },
            { key: "lastInvoice", label: "Invoice this season", format: (v: string) => formatSeasonalInvoiceThisSeason(v) },
          ]}
          data={customers}
          drilldown={(row) =>
            withRowTenant(
              {
                metric: "invoices",
                customer: row.customer,
                year: patternSeasons[0] ? String(patternSeasons[0].year) : undefined,
                month: windowInfo.month ? String(windowInfo.month) : undefined,
              },
              row
            )
          }
        />
      </div>

      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">
          Products missed
          {products.length ? " · " + products.length.toLocaleString("en-US") + " largest first" : ""}
        </h3>
        <DataTable
          columns={[
            { key: "product", label: "Product" },
            { key: "description", label: "Description" },
            { key: "seasons", label: seasonName + " seasons" },
            { key: "predictedSales", label: "Missed $", format: (v: number) => money(v) },
          ]}
          data={products}
          drilldown={(row) =>
            withRowTenant(
              {
                metric: "lines",
                product: row.product,
                year: patternSeasons[0] ? String(patternSeasons[0].year) : undefined,
                month: windowInfo.month ? String(windowInfo.month) : undefined,
              },
              row
            )
          }
        />
      </div>
    </div>
  );
}
