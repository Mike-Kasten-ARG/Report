"use client";
import { useEffect, useState } from "react";
import DataTable from "../../components/DataTable";
import ChartContainer from "../../components/ChartContainer";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import UsHeatMap from "../../components/UsHeatMap";
import { withRowTenant } from "../../lib/combinedChartLabel";
import { formatMoneyExact } from "../../lib/format/display";
import { weightedRatio } from "../../lib/tableViews";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";
import { UiError } from "../../components/UiStates";

export default function StateBreakdown() {
  const { year, month, suffix } = useInvoiceQuery();
  const [states, setStates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/geography${suffix}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) {
          setError(d.error);
          setStates([]);
        } else {
          setStates(Array.isArray(d) ? d : d.data || []);
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [year, month, suffix]);

  const fmt = (n: number) => formatMoneyExact(n, "signed", "$0.00");

  if (loading) return <DashPageSkeleton title="State Breakdown" kpis={0} charts={1} tables={1} />;

  if (error)
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">State Breakdown</h1>
        <UiError error={error} />
      </div>
    );

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">State Breakdown</h1>
      <ChartContainer title="Geographic Heat Map">
        <UsHeatMap rows={states} />
      </ChartContainer>
      <div className="bg-m-card rounded-lg p-5 border border-m-border mt-8">
        <h3 className="text-sm font-medium text-m-text-muted mb-4">Sales by State</h3>
        <DataTable
          columns={[
            { key: "state", label: "State" },
            { key: "total", label: "Total Sales", format: (v: number) => fmt(v) },
            { key: "count", label: "Invoice Count" },
            {
              key: "avg",
              label: "Avg Invoice",
              format: (v: number) => fmt(v),
              total: false,
              footer: function (rows: Record<string, unknown>[]) {
                return weightedRatio(rows, "total", "count");
              },
            },
          ]}
          data={states}
          drilldown={(row) => withRowTenant({ metric: "invoices", state: row.state }, row)}
        />
      </div>
    </div>
  );
}
