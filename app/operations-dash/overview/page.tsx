"use client";

import dynamic from "next/dynamic";
import { DataTimestamp, KpiSkeleton } from "../../components/DashLoadStates";
import KPICard from "../../components/KPICard";
import OpsFilters from "../../components/OpsFilters";
import OpsOverviewSliceRetry from "../../components/OpsOverviewSliceRetry";
import { UiError } from "../../components/UiStates";
import { formatLevelPct } from "../../lib/formatSigned";
import { useOpsOverviewLoad } from "../../lib/useOpsOverviewLoad";
import { useOpsQuery } from "../../lib/useOpsQuery";

const OpsOverviewCharts = dynamic(function () {
  return import("../../components/OpsOverviewCharts");
}, {
  ssr: false,
  loading: function () {
    return <div className="h-64 rounded-xl border border-m-border bg-m-card animate-pulse" />;
  },
});

function PulseCard() {
  return <KpiSkeleton tall />;
}

export default function OpsOverviewPage() {
  const query = useOpsQuery();
  const { data, loading, filling, error, slicesFailed, retry } = useOpsOverviewLoad(query.suffix);

  if (error && !data) {
    return <UiError title="Fill & Rates" error={error} onRetry={retry} />;
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};
  const label = data?.kpiLabel || "MTD";
  const showFill = !loading || data;
  const ageFailed = slicesFailed && kpis.avgOrderAge == null;
  const showAge = kpis.avgOrderAge != null || (!filling && !ageFailed);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Fill & Rates</h1>
        <OpsFilters
          warehouses={catalogs.warehouses || []}
          writers={catalogs.writers || []}
          yearMonths={catalogs.yearMonths || []}
          warehouse={query.warehouse}
          writer={query.writer}
          yearMonth={query.yearMonth}
        />
      </div>
      <DataTimestamp asOf={data?.windows?.asOf || data?.asOf} extra={data?.ruleNote || "Fill = qty shipped ÷ qty ordered, clamped 0–100%."} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        {showFill ? (
          <KPICard
            title={"Fill Rate " + label}
            value={formatLevelPct(kpis.fillRate)}
            trend={kpis.fillTrend}
            trendUp={kpis.fillTrendUp}
            subtitle="Qty shipped ÷ qty ordered, 0–100%"
          />
        ) : (
          <PulseCard />
        )}
        {showFill ? (
          <KPICard
            title={"Backorder Rate " + label}
            value={formatLevelPct(kpis.backorderRate)}
            trend={kpis.boTrend}
            trendUp={kpis.boTrendUp}
            subtitle="Qty backordered ÷ qty ordered, 0–100%"
          />
        ) : (
          <PulseCard />
        )}
        {ageFailed ? (
          <OpsOverviewSliceRetry kicker="Avg Order Age" error={error} onRetry={retry} />
        ) : showAge ? (
          <KPICard
            title="Avg Order Age"
            value={kpis.avgOrderAge == null ? "—" : Number(kpis.avgOrderAge).toFixed(1)}
            subtitle="Days open on live sales orders"
          />
        ) : (
          <PulseCard />
        )}
      </div>

      <OpsOverviewCharts
        rates={data?.rates || []}
        invoices={data?.invoices || []}
        orderAge={data?.orderAge || []}
        filling={filling}
        failed={slicesFailed}
        error={error}
        onRetry={retry}
      />
    </div>
  );
}
