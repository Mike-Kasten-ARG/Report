"use client";
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import KPICard from "../../components/KPICard";
import ChartContainer from "../../components/ChartContainer";
import { useDrillMenu } from "../../components/ContextMenu";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const MIX_COLORS = {
  under500: "#4c3d66",
  from500: "#6d2b78",
  from2k: "#a21d5a",
  from10k: "#c2185b",
};

function compactMoney(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(1) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(1) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function formatPct(pct: number | null | undefined) {
  if (pct == null || Number.isNaN(Number(pct))) return "N/A";
  const n = Number(pct);
  return (n >= 0 ? "+" : "") + n.toFixed(1) + "%";
}

function clip(text: string, n: number) {
  const value = String(text || "");
  if (value.length <= n) return value;
  return value.slice(0, n - 1) + "…";
}

function MixTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  const keys: Record<string, string> = {
    under500Pct: "under500",
    from500Pct: "from500",
    from2kPct: "from2k",
    from10kPct: "from10k",
  };
  return (
    <div className="bg-[#1a1024] border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{label} · {compactMoney(Number(row.total) || 0)}</p>
      {payload.map((entry: any) => (
        <p key={entry.dataKey} style={{ color: entry.color }}>
          {entry.name}: {Number(entry.value || 0).toFixed(1)}% · {compactMoney(Number(row[keys[entry.dataKey]] || 0))}
        </p>
      ))}
    </div>
  );
}

function YoYTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-[#1a1024] border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{label}</p>
      <p className="text-[#c2185b]">
        {row.currentYear}: {compactMoney(Number(row.current) || 0)}
        {row.currentInvoices ? " · " + Number(row.currentInvoices).toLocaleString("en-US") + " inv" : ""}
      </p>
      <p className="text-[#6d2b78]">
        {row.priorYear}: {compactMoney(Number(row.previous) || 0)}
        {row.previousInvoices ? " · " + Number(row.previousInvoices).toLocaleString("en-US") + " inv" : ""}
      </p>
      <p className={Number(row.delta) >= 0 ? "text-green-400" : "text-red-400"}>
        {compactMoney(Number(row.delta) || 0)} · {formatPct(row.pct)}
      </p>
    </div>
  );
}

function MoverTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-[#1a1024] border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.fullName || row.name}</p>
      <p className="text-[#c2185b]">Now: {compactMoney(Number(row.current) || 0)}</p>
      <p className="text-m-text-muted">Last year: {compactMoney(Number(row.previous) || 0)}</p>
      <p className={Number(row.delta) >= 0 ? "text-green-400" : "text-red-400"}>
        {compactMoney(Number(row.delta) || 0)} · {formatPct(row.pct)}
      </p>
    </div>
  );
}

function MoverChart({
  rows,
  onSelect,
  positive,
}: {
  rows: any[];
  onSelect: (name: string) => void;
  positive: boolean;
}) {
  if (!rows.length) {
    return <p className="text-sm text-m-text-muted px-1">No {positive ? "gains" : "drops"} vs last year in this filter.</p>;
  }
  return (
    <div style={{ height: Math.max(220, rows.length * 42) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
          onClick={(e: any) => {
            const name = e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
              ? e.activePayload[0].payload.fullName
              : "";
            if (name) onSelect(name);
          }}
        >
          <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
          <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
          <YAxis type="category" dataKey="name" tick={TICK} width={128} interval={0} />
          <Tooltip content={<MoverTooltip />} cursor={{ fill: "rgba(194,24,91,0.12)" }} />
          <Bar dataKey="delta" name="Change" radius={[0, 4, 4, 0]} cursor="pointer">
            {rows.map((row: any, i: number) => (
              <Cell key={i} fill={row.delta >= 0 ? "#22c55e" : "#ef4444"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function InvoiceTrends() {
  const { year, month, suffix } = useInvoiceQuery();
  const { go } = useDrillMenu();
  const [trends, setTrends] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/trends${suffix}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) setError(d.error);
        else setTrends(d);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [year, month, suffix]);

  if (loading)
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );

  if (error)
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Trends</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  const headlines = trends?.headlines || {};
  const yoyMonths = (trends?.yoyMonths || []).map((row: any) => ({
    ...row,
    currentYear: String(trends.compareYear),
    priorYear: String(trends.priorYear),
  }));
  const heating = (trends?.heating || []).map((row: any) => ({
    ...row,
    fullName: row.name,
    name: clip(row.name, 16),
  }));
  const cooling = (trends?.cooling || []).map((row: any) => ({
    ...row,
    fullName: row.name,
    name: clip(row.name, 16),
  }));
  const customers = (trends?.customerSwings || []).map((row: any) => ({
    ...row,
    fullName: row.name,
    name: clip(row.name, 18),
  }));
  const beat = trends?.beatLastYear || { wins: 0, months: 0 };
  const vs = trends?.vsLabel || "LYTD";

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-1">Trends</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Same-month pace vs last year, who is heating up, and whether bigger invoices are coming back.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard
          title="On Fire"
          value={headlines.hottest ? formatPct(headlines.hottest.pct) : "N/A"}
          subtitle={headlines.hottest ? headlines.hottest.label + " · " + compactMoney(headlines.hottest.revenue) : "Need a comparable month last year"}
          trend={headlines.hottest ? compactMoney(headlines.hottest.delta) + " vs last year" : undefined}
          trendUp={headlines.hottest ? headlines.hottest.delta >= 0 : undefined}
          drilldown={headlines.hottest ? { metric: "invoices", period: headlines.hottest.period } : undefined}
        />
        <KPICard
          title="Soft Spot"
          value={headlines.softest ? formatPct(headlines.softest.pct) : "N/A"}
          subtitle={headlines.softest ? headlines.softest.label + " · " + compactMoney(headlines.softest.revenue) : "No down month vs last year"}
          trend={headlines.softest ? compactMoney(headlines.softest.delta) + " vs last year" : undefined}
          trendUp={headlines.softest ? headlines.softest.delta >= 0 : undefined}
          drilldown={headlines.softest ? { metric: "invoices", period: headlines.softest.period } : undefined}
        />
        <KPICard
          title="3-Month Pace"
          value={headlines.pace ? formatPct(headlines.pace.pct) : "N/A"}
          subtitle={headlines.pace ? headlines.pace.label + " · " + compactMoney(headlines.pace.current) : "Not enough months"}
          trend={headlines.pace ? compactMoney(headlines.pace.current - headlines.pace.previous) + " vs last year" : undefined}
          trendUp={headlines.pace ? headlines.pace.pct >= 0 : undefined}
          drilldown={headlines.pace ? { metric: "invoices", period: String(trends.compareYear) } : undefined}
        />
        <KPICard
          title="Ticket Size"
          value={headlines.ticket ? compactMoney(headlines.ticket.current) : "$0"}
          subtitle={"Avg invoice vs " + vs}
          trend={headlines.ticket ? formatPct(headlines.ticket.pct) + " vs " + vs : undefined}
          trendUp={headlines.ticket ? headlines.ticket.pct >= 0 : undefined}
          drilldown={{ metric: "avgInvoiceValue" }}
        />
      </div>

      <ChartContainer title={"This Year vs Last Year (" + (trends?.compareYear || "") + " vs " + (trends?.priorYear || "") + ")"}>
        <p className="text-[10px] text-m-text-muted mb-3">
          {beat.months
            ? "Beating last year in " + beat.wins + " of " + beat.months + " months. Click a month for invoices."
            : "Click a month for invoices."}
          {headlines.record ? " Peak month in view: " + headlines.record.label + " " + compactMoney(headlines.record.revenue) + "." : ""}
        </p>
        {yoyMonths.length === 0 ? (
          <p className="text-sm text-m-text-muted px-1">No monthly trend data for this filter.</p>
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={yoyMonths}
                onClick={(e: any) => {
                  const period = e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                    ? e.activePayload[0].payload.period
                    : "";
                  if (period) go({ metric: "invoices", period });
                }}
              >
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis dataKey="month" tick={TICK} />
                <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} width={56} />
                <Tooltip content={<YoYTooltip />} />
                <Legend wrapperStyle={{ color: "#9e8fb8", fontSize: 12 }} />
                <Bar dataKey="previous" name={String(trends.priorYear)} fill="#6d2b78" radius={[3, 3, 0, 0]} cursor="pointer" />
                <Bar dataKey="current" name={String(trends.compareYear)} fill="#c2185b" radius={[3, 3, 0, 0]} cursor="pointer" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartContainer>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8">
        <ChartContainer title="Heating Up">
          <p className="text-[10px] text-m-text-muted mb-2">Salesmen with the biggest dollar gain vs {vs}. Click for invoices.</p>
          <MoverChart rows={heating} positive={true} onSelect={(salesman) => go({ metric: "invoices", salesman })} />
        </ChartContainer>
        <ChartContainer title="Cooling Off">
          <p className="text-[10px] text-m-text-muted mb-2">Salesmen with the biggest dollar drop vs {vs}. Click for invoices.</p>
          <MoverChart rows={cooling} positive={false} onSelect={(salesman) => go({ metric: "invoices", salesman })} />
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8">
        <ChartContainer title="Customer Whales">
          <p className="text-[10px] text-m-text-muted mb-2">Accounts with the largest dollar swing vs {vs}. Click for invoices.</p>
          {customers.length === 0 ? (
            <p className="text-sm text-m-text-muted px-1">No material customer swings for this filter.</p>
          ) : (
            <div style={{ height: Math.max(280, customers.length * 36) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={customers}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                  onClick={(e: any) => {
                    const cust = e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                      ? e.activePayload[0].payload.cust
                      : "";
                    if (cust) go({ metric: "invoices", cust });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                  <YAxis type="category" dataKey="name" tick={TICK} width={140} interval={0} />
                  <Tooltip content={<MoverTooltip />} cursor={{ fill: "rgba(194,24,91,0.12)" }} />
                  <Bar dataKey="delta" name="Change" radius={[0, 4, 4, 0]} cursor="pointer">
                    {customers.map((row: any, i: number) => (
                      <Cell key={i} fill={row.delta >= 0 ? "#22c55e" : "#ef4444"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartContainer>
        <ChartContainer title="Where the Dollars Sit">
          <p className="text-[10px] text-m-text-muted mb-2">Share of merchandise sales by invoice size. More $10K+ means bigger tickets are back.</p>
          {!trends?.sizeMix || trends.sizeMix.length === 0 ? (
            <p className="text-sm text-m-text-muted px-1">No invoice mix for this filter.</p>
          ) : (
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trends.sizeMix}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="year" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => Number(v).toFixed(0) + "%"} width={44} domain={[0, 100]} />
                  <Tooltip content={<MixTooltip />} />
                  <Legend wrapperStyle={{ color: "#9e8fb8", fontSize: 12 }} />
                  <Bar dataKey="under500Pct" name="Under $500" stackId="mix" fill={MIX_COLORS.under500} />
                  <Bar dataKey="from500Pct" name="$500–$2K" stackId="mix" fill={MIX_COLORS.from500} />
                  <Bar dataKey="from2kPct" name="$2K–$10K" stackId="mix" fill={MIX_COLORS.from2k} />
                  <Bar dataKey="from10kPct" name="$10K+" stackId="mix" fill={MIX_COLORS.from10k} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartContainer>
      </div>
    </div>
  );
}
