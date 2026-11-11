"use client";

import { useEffect, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import KPICard from "../../components/KPICard";
import { compactMoney } from "../../components/OpenOrderControls";
import { formatDate } from "../../lib/format/display";
import { GL_OVERVIEW_PRODUCT_SALES_YTD_LABEL } from "../../lib/glCopy";
import { fmtAcct, fmtCard, fmtPct } from "../../lib/glFormat";
import { useGlQuery } from "../../lib/useGlQuery";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { UiError } from "../../components/UiStates";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function sumMarked(rows: any[], key: string) {
  let total = 0;
  let any = false;
  for (let i = 0; i < rows.length; i++) {
    const n = Number(rows[i] && rows[i][key]);
    if (rows[i] == null || rows[i][key] == null || !Number.isFinite(n)) continue;
    any = true;
    total += n;
  }
  return any ? total : null;
}

export default function GlRatiosPage() {
  const query = useGlQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/gl/ratios" + query.suffix)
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
    return <DashPageSkeleton title="Financial Ratios" kpis={4} charts={1} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Financial Ratios</h1>
        <UiError error={error} />
      </div>
    );
  }

  const cards = data?.cards || [];
  const groups = data?.groups || [];
  const featured = cards.slice(0, 8);
  const futureMonths = (data?.futureTrend || []).map(function (row: any) {
    return row.month || row.key;
  });
  const futureNote =
    data?.futureNote ||
    (futureMonths.length
      ? futureMonths.join(", ") + " labeled Budget / Future — not in actual KPIs, YTD, or variance."
      : "");
  const trend = (data?.trend || []).concat(data?.futureTrend || []);

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-1">Financial Ratios</h1>
      <p className="text-sm text-m-text-muted mb-2">
        Wholesale distribution metrics from GL actuals as of {formatDate(data?.asOf) || "—"}. Future / budget months after as-of are excluded from KPIs, YTD, and variance. Inventory, AR, AP, and sales drive cash conversion.
      </p>
      {futureNote ? <p className="text-xs text-m-text-muted mb-6">{futureNote}</p> : <div className="mb-6" />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {featured.map((card: any) => (
          <KPICard
            key={card.key}
            title={card.label}
            value={card.insufficientData ? "insufficient data" : fmtCard(card.format, card.value)}
            subtitle={card.hint}
            trend={card.momPct != null ? fmtPct(card.momPct) + " MoM" : undefined}
            trendUp={card.mom != null ? card.mom >= 0 : undefined}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-7">
          <ChartContainer title="Ratio trend (24 months)">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={TICK} />
                  <YAxis tick={TICK} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="currentRatio" name="Current" stroke="#c2185b" dot={false} />
                  <Line type="monotone" dataKey="quickRatio" name="Quick" stroke="#f97316" dot={false} />
                  <Line type="monotone" dataKey="gmroi" name="GMROI" stroke="#22c55e" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-5">
          <ChartContainer title="Cash conversion (days)">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tick={TICK} />
                  <YAxis tick={TICK} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="ccc" name="CCC (days)" stroke="#60a5fa" dot={false} />
                  <Line type="monotone" dataKey="grossMarginPct" name="Gross Margin %" stroke="#c4a574" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      </div>

      <ChartContainer title="Ratio detail">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border text-m-text-muted text-left">
                <th className="px-3 py-2 font-medium">Metric</th>
                <th className="px-3 py-2 font-medium text-right">Value</th>
                <th className="px-3 py-2 font-medium text-right">MoM</th>
                <th className="px-3 py-2 font-medium">Why it matters for distribution</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((card: any) => (
                <tr key={card.key} className="border-b border-m-border/50">
                  <td className="px-3 py-2 text-white">{card.label}</td>
                  <td className="px-3 py-2 text-right text-white font-medium">
                    {card.insufficientData ? "insufficient data" : fmtCard(card.format, card.value)}
                  </td>
                  <td className="px-3 py-2 text-right text-m-text-muted">{card.momPct == null ? "—" : fmtPct(card.momPct)}</td>
                  <td className="px-3 py-2 text-m-text-muted">{card.hint}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartContainer>

      <div className="mt-6">
        <ChartContainer title="Balance sheet groups feeding the ratios">
          <p className="text-[10px] text-m-text-muted mb-3">
            Cash {fmtAcct(data?.cash)} · Current assets {fmtAcct(data?.currentAssets)} · Inventory {fmtAcct(data?.inventory)} ·
            Current liabilities {fmtAcct(data?.currentLiabilities)} · {GL_OVERVIEW_PRODUCT_SALES_YTD_LABEL} {compactMoney(data?.netSales || 0)}
          </p>
          <div className="overflow-x-auto">
            <p className="text-[10px] text-m-text-muted mb-3">
              Working capital is current assets minus current liabilities. A marked cell is in that total.
              Taxes payable (TAXPAY) and other current liabilities (OTHCURLI) are current liabilities, with AP, cards, deposits, payroll, accruals, rent, and the current-liability control.
            </p>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-m-border text-m-text-muted text-left">
                  <th className="px-2 py-2">Account group</th>
                  <th className="px-2 py-2 text-right">Cash</th>
                  <th className="px-2 py-2 text-right">Current assets</th>
                  <th className="px-2 py-2 text-right">CA − inventory</th>
                  <th className="px-2 py-2 text-right">Current liabilities</th>
                  <th className="px-2 py-2 text-right">Inventory</th>
                  <th className="px-2 py-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((row: any) => (
                  <tr key={row.group} className="border-b border-m-border/40">
                    <td className="px-2 py-1.5 text-white">{row.group}</td>
                    <td className="px-2 py-1.5 text-right">{row.cash == null ? "" : fmtAcct(row.cash)}</td>
                    <td className="px-2 py-1.5 text-right">{row.currentAssets == null ? "" : fmtAcct(row.currentAssets)}</td>
                    <td className="px-2 py-1.5 text-right">{row.currentAssetsExInv == null ? "" : fmtAcct(row.currentAssetsExInv)}</td>
                    <td className="px-2 py-1.5 text-right">{row.currentLiabilities == null ? "" : fmtAcct(row.currentLiabilities)}</td>
                    <td className="px-2 py-1.5 text-right">{row.inventory == null ? "" : fmtAcct(row.inventory)}</td>
                    <td className="px-2 py-1.5 text-right text-white">{fmtAcct(row.value)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-m-border text-white">
                  <td className="px-2 py-2 font-medium">Marked total</td>
                  <td className="px-2 py-2 text-right">{fmtAcct(sumMarked(groups, "cash"))}</td>
                  <td className="px-2 py-2 text-right">{fmtAcct(sumMarked(groups, "currentAssets"))}</td>
                  <td className="px-2 py-2 text-right">{fmtAcct(sumMarked(groups, "currentAssetsExInv"))}</td>
                  <td className="px-2 py-2 text-right">{fmtAcct(sumMarked(groups, "currentLiabilities"))}</td>
                  <td className="px-2 py-2 text-right">{fmtAcct(sumMarked(groups, "inventory"))}</td>
                  <td className="px-2 py-2 text-right">{fmtAcct(sumMarked(groups, "value"))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </ChartContainer>
      </div>
    </div>
  );
}
