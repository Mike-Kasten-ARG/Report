"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "./ChartContainer";
import { compactCount } from "./OpenOrderControls";
import { formatMonth } from "../lib/format/display";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function fillRatesLegendLabel(value: any, entry: any) {
  const key = entry && (entry.dataKey != null ? entry.dataKey : entry.payload && entry.payload.dataKey);
  return <span data-series={key == null ? "" : String(key)}>{value}</span>;
}

export default function OpsOverviewCharts({
  rates,
  invoices,
  orderAge,
  filling,
}: {
  rates: { yearmonth: string; fill: number; bo: number }[];
  invoices: { yearmonth: string; invoices: number }[];
  orderAge: { yearmonth: string; avgAge: number }[];
  filling?: boolean;
}) {
  return (
    <>
      <ChartContainer title="Fill and backorder rates" loading={!!filling && !(rates || []).length}>
        <p className="text-[10px] text-m-text-muted mb-2">Rates are shown from 0–100%.</p>
        <div className="h-64 ops-fill-rates-chart">
          {!(rates || []).length ? (
            <p className="text-sm text-m-text-muted">No invoice lines for this filter.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={(rates || []).map(function (row) {
                  return Object.assign({}, row, { yearmonth: formatMonth(row.yearmonth) });
                })}
                margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis dataKey="yearmonth" tick={TICK} />
                <YAxis tick={TICK} domain={[0, 100]} tickFormatter={(v) => v + "%"} />
                <Tooltip formatter={(v: any) => Number(v || 0).toFixed(1) + "%"} />
                <Legend formatter={fillRatesLegendLabel} />
                <Line type="monotone" dataKey="fill" name="Fill %" stroke="#60a5fa" strokeWidth={2} dot={false} fill="none" />
                <Line type="monotone" dataKey="bo" name="Backorder %" stroke="#c2185b" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </ChartContainer>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mt-6">
        <ChartContainer title="Avg Order Age" loading={!!filling && !(orderAge || []).length}>
          <p className="text-[10px] text-m-text-muted mb-2">Average days open by order month on live sales orders.</p>
          <div className="h-64">
            {!(orderAge || []).length ? (
              <p className="text-sm text-m-text-muted">No open orders for this filter.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={(orderAge || []).map(function (row) {
                    return Object.assign({}, row, { yearmonth: formatMonth(row.yearmonth) });
                  })}
                  margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="yearmonth" tick={TICK} />
                  <YAxis tick={TICK} />
                  <Tooltip />
                  <Area type="monotone" dataKey="avgAge" name="Avg age (days)" stroke="#60a5fa" fill="#60a5fa55" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
        <ChartContainer title="Invoices Processed" loading={!!filling && !(invoices || []).length}>
          <div className="h-64">
            {!(invoices || []).length ? (
              <p className="text-sm text-m-text-muted">No invoices for this filter.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={(invoices || []).map(function (row) {
                    return Object.assign({}, row, { yearmonth: formatMonth(row.yearmonth) });
                  })}
                  margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="yearmonth" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactCount(Number(v))} />
                  <Tooltip />
                  <Area type="monotone" dataKey="invoices" name="Invoices" stroke="#93c5fd" fill="#93c5fd55" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>
    </>
  );
}
