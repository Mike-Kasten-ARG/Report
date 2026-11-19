"use client";
// @ts-nocheck

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import KPICard from "../../components/KPICard";
import StatementChrome from "../../components/StatementChrome";
import StatementLayoutPicker from "../../components/StatementLayoutPicker";
import StatementReconBadge from "../../components/StatementReconBadge";
import { compactMoney } from "../../components/OpenOrderControls";
import { fmtAcct } from "../../lib/glFormat";
import { useGlQuery } from "../../lib/useGlQuery";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import GlStatementPackageButton from "../../components/GlStatementPackageButton";
import CashFlowUnmappedAccounts from "../../components/CashFlowUnmappedAccounts";
import { CashFlowSectionCard } from "../../components/CashFlowLineDrill";
import CashFlowCompsTable from "../../components/CashFlowCompsTable";
import { UiError } from "../../components/UiStates";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
/** Light overrides --cf-* under html[data-theme="light"]. Dark uses the hex fallbacks. */
const CASH_FLOW_CHROME = {
  cash: "var(--cf-cash, #14b8a6)",
  investing: "var(--cf-investing, #f59e0b)",
};
const COLORS = {
  cash: CASH_FLOW_CHROME.cash,
  operating: "#3b82f6",
  investing: CASH_FLOW_CHROME.investing,
  financing: "#a855f7",
  other: "#9e8fb8",
  in: "#22c55e",
  out: "#ef4444",
};

function moneyColor(n: number) {
  if (n > 0.5) return "text-green-400";
  if (n < -0.5) return "text-red-400";
  return "text-white";
}

function verb(n: number) {
  return n >= 0 ? "Brought in" : "Used";
}

function Waterfall({ rows }: { rows: any[] }) {
  if (!rows || !rows.length) return <p className="text-sm text-m-text-muted">No cash bridge for this period.</p>;
  let min = 0;
  let max = 0;
  for (let i = 0; i < rows.length; i++) {
    min = Math.min(min, Number(rows[i].start) || 0, Number(rows[i].end) || 0);
    max = Math.max(max, Number(rows[i].start) || 0, Number(rows[i].end) || 0);
  }
  if (max === min) max = min + 1;
  const span = max - min;

  return (
    <div className="space-y-2">
      {rows.map((row) => {
        const start = Number(row.start) || 0;
        const end = Number(row.end) || 0;
        const left = ((Math.min(start, end) - min) / span) * 100;
        const width = Math.max(2, (Math.abs(end - start) / span) * 100);
        const fill =
          row.kind === "total"
            ? COLORS.cash
            : row.value >= 0
              ? COLORS.in
              : COLORS.out;
        return (
          <div key={row.name} className="grid grid-cols-12 gap-3 items-center">
            <p className="col-span-3 text-sm text-white truncate" title={row.name}>
              {row.name}
            </p>
            <div className="col-span-6 h-7 rounded-md bg-[#1a1226] relative overflow-hidden">
              <div
                className="absolute top-0 h-full rounded-md"
                style={{ left: left + "%", width: width + "%", background: fill, opacity: 0.92 }}
              />
            </div>
            <p className={"col-span-3 text-right text-sm font-medium " + moneyColor(row.value)}>
              {row.kind === "total" ? compactMoney(row.value) : (row.value > 0 ? "+" : "") + compactMoney(row.value)}
            </p>
          </div>
        );
      })}
      <div className="flex gap-4 text-[10px] text-m-text-muted pt-1">
        <span><span className="inline-block w-2 h-2 rounded-sm mr-1" style={{ background: COLORS.cash }} />Cash balance</span>
        <span><span className="inline-block w-2 h-2 rounded-sm mr-1" style={{ background: COLORS.in }} />Source</span>
        <span><span className="inline-block w-2 h-2 rounded-sm mr-1" style={{ background: COLORS.out }} />Use</span>
      </div>
    </div>
  );
}

function BridgeCard({ label, value, sub, color, large, signed }: { label: string; value: number; sub?: string; color: string; large?: boolean; signed?: boolean }) {
  const valueColor = signed ? (value > 0.5 ? COLORS.in : value < -0.5 ? COLORS.out : "#ffffff") : color;
  return (
    <div className="min-w-[140px] flex-1 rounded-xl border border-m-border bg-m-card p-4" style={{ borderTopWidth: 3, borderTopColor: color }}>
      <p className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</p>
      <p className={(large ? "text-3xl" : "text-2xl") + " font-bold mt-1"} style={{ color: valueColor }}>
        {compactMoney(value)}
      </p>
      {sub ? <p className="text-xs text-m-text-muted mt-1">{sub}</p> : null}
    </div>
  );
}

export default function GlCashFlowPage() {
  const query = useGlQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/gl/cash-flow" + query.suffix)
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
  }, [query.suffix, reload]);

  if (loading && !data) {
    return <DashPageSkeleton title="Cash Flow Statement" kpis={4} charts={1} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Cash Flow Statement</h1>
        <UiError error={error} />
      </div>
    );
  }

  const prior = data?.prior;
  const compare = [
    { name: "Operations", thisYear: data?.operating || 0, lastYear: prior ? prior.operating : 0 },
    { name: "Investing", thisYear: data?.investing || 0, lastYear: prior ? prior.investing : 0 },
    { name: "Financing", thisYear: data?.financing || 0, lastYear: prior ? prior.financing : 0 },
    { name: "Net change", thisYear: data?.netChange || 0, lastYear: prior ? prior.netChange : 0 },
  ];

  return (
    <div>
      <StatementChrome
        title="Cash Flow Statement"
        subtitle={
          "Indirect method · Mo / Q / YTD / PY · through " +
          (data?.asOfLabel || "—") +
          " · starting cash as of " +
          (data?.beginLabel || "prior year-end") +
          (data?.layoutName ? " · " + data.layoutName : "") +
          (data?.savedLayout ? " (saved for this customer)" : "")
        }
        badge={
          data?.recon ? (
            <StatementReconBadge recon={data.recon} />
          ) : (
            <StatementReconBadge
              recon={{
                status: data?.ties ? "reconciled" : "review_required",
                label: data?.ties ? "RECONCILED" : "REVIEW REQUIRED",
              }}
            />
          )
        }
        actions={
          <>
            <StatementLayoutPicker
              kind="cf"
              dataReady={!loading}
              onActivated={function () {
                setReload(function (n) {
                  return n + 1;
                });
              }}
            />
            <GlStatementPackageButton querySuffix={query.suffix} />
          </>
        }
      >
        <p className="text-sm text-white mb-6 max-w-4xl">{data?.story}</p>
      </StatementChrome>

      {data?.partialBanner ? (
        <div
          data-testid="cf-partial-banner"
          role="alert"
          className="mb-4 rounded-lg border border-amber-500/50 bg-amber-950/40 px-4 py-3 text-sm font-medium text-amber-100"
        >
          {data.partialBanner}
        </div>
      ) : null}
      {data?.monthAlignBanner ? (
        <div
          data-testid="cf-month-align-banner"
          role="alert"
          className="mb-4 rounded-lg border border-amber-500/50 bg-amber-950/40 px-4 py-3 text-sm font-medium text-amber-100"
        >
          {data.monthAlignBanner}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2 mb-6" data-testid="cf-trust-strip">
        {data?.recon ? (
          <StatementReconBadge recon={data.recon} />
        ) : (
          <StatementReconBadge
            recon={{
              status: data?.ties ? "reconciled" : "review_required",
              label: data?.ties ? "RECONCILED" : "REVIEW REQUIRED",
            }}
          />
        )}
        {(data?.nonCash || []).length ? (
          <span className="text-xs px-2.5 py-1 rounded-full border text-teal-300 border-teal-500/40 bg-teal-500/10">
            Non-cash add-back {compactMoney(data.depreciation || 0)}
          </span>
        ) : (
          <span className="text-xs px-2.5 py-1 rounded-full border text-m-text-muted border-m-border bg-m-card">
            No non-cash add-back this span
          </span>
        )}
        {Math.abs(Number(data?.other) || 0) >= 0.5 ? (
          <span className="text-xs px-2.5 py-1 rounded-full border text-amber-300 border-amber-500/40 bg-amber-500/10">
            Unexplained residual {compactMoney(data.other)}
          </span>
        ) : (
          <span className="text-xs px-2.5 py-1 rounded-full border text-green-300 border-green-500/30 bg-green-500/10">
            No opaque Other / Reconciling dump
          </span>
        )}
        {(data?.trust?.unmappedAccounts || []).length ? (
          <span
            className="text-xs px-2.5 py-1 rounded-full border text-amber-300 border-amber-500/40 bg-amber-500/10"
            data-testid="cf-unmapped-chip"
          >
            {(data.trust.unmappedAccounts || []).length} unmapped GL account
            {(data.trust.unmappedAccounts || []).length === 1 ? "" : "s"}
          </span>
        ) : (
          <span className="text-xs px-2.5 py-1 rounded-full border text-green-300 border-green-500/30 bg-green-500/10">
            All active GL accounts are mapped
          </span>
        )}
      </div>
      {data?.trust?.residualNote ? (
        <p className="text-xs text-commentary mb-6 max-w-4xl" data-testid="cf-residual-note">
          {data.trust.residualNote}
        </p>
      ) : null}
      <CashFlowUnmappedAccounts rows={data?.trust?.unmappedAccounts} />

      <div
        className="bg-m-card rounded-lg border border-m-border p-5 mb-6"
        data-testid="cf-cash-recon"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Cash rollforward</p>
            <p className="text-sm text-white mt-1">Beginning cash + period activity = ending cash</p>
          </div>
          {data?.recon ? <StatementReconBadge recon={data.recon} /> : null}
        </div>
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-m-text-muted">Beginning cash{data?.beginLabel ? " · " + data.beginLabel : ""}</span>
            <span className="tabular-nums text-white">{fmtAcct(data?.beginCash || 0)}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-m-text-muted">
              + Period activity
              <span className="block text-[10px] mt-0.5">
                Operations {fmtAcct(data?.operating || 0)}
                {" · "}
                Investing {fmtAcct(data?.investing || 0)}
                {" · "}
                Financing {fmtAcct(data?.financing || 0)}
              </span>
            </span>
            <span className={"tabular-nums font-medium " + moneyColor(data?.periodActivity || 0)}>
              {fmtAcct(data?.periodActivity != null ? data.periodActivity : (data?.operating || 0) + (data?.investing || 0) + (data?.financing || 0))}
            </span>
          </div>
          <div className="flex justify-between gap-4 pt-1 border-t border-m-border/50">
            <span className="text-white">= Ending cash (rollforward)</span>
            <span className="tabular-nums text-white font-semibold">
              {fmtAcct(data?.impliedEndCash != null ? data.impliedEndCash : (data?.beginCash || 0) + (data?.operating || 0) + (data?.investing || 0) + (data?.financing || 0))}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-m-text-muted">Ending cash (books){data?.asOfLabel ? " · " + data.asOfLabel : ""}</span>
            <span className="tabular-nums text-white font-semibold">{fmtAcct(data?.endCash || 0)}</span>
          </div>
        </div>
        {data?.recon?.note ? (
          <p className="text-xs text-commentary mt-3">{data.recon.note}</p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-stretch gap-2 mb-8">
        <BridgeCard label="Beginning cash" value={data?.beginCash || 0} sub={data?.beginLabel} color={COLORS.cash} />
        <div className="hidden md:flex items-center text-m-text-muted px-1">+</div>
        <BridgeCard
          label="Period activity"
          value={
            data?.periodActivity != null
              ? data.periodActivity
              : (data?.operating || 0) + (data?.investing || 0) + (data?.financing || 0)
          }
          sub="Operations + investing + financing"
          color={COLORS.operating}
          signed
        />
        <div className="hidden md:flex items-center text-m-text-muted px-1">=</div>
        <BridgeCard label="Ending cash" value={data?.endCash || 0} sub={data?.asOfLabel} color={COLORS.cash} large />
      </div>
      <div className="flex flex-wrap items-stretch gap-2 mb-8">
        <BridgeCard
          label="Operations"
          value={data?.operating || 0}
          sub={verb(data?.operating || 0) + " from the trading cycle"}
          color={COLORS.operating}
          signed
        />
        <BridgeCard
          label="Investing"
          value={data?.investing || 0}
          sub={verb(data?.investing || 0) + " on assets"}
          color={COLORS.investing}
          signed
        />
        <BridgeCard
          label="Financing"
          value={data?.financing || 0}
          sub={verb(data?.financing || 0) + " with owners & lenders"}
          color={COLORS.financing}
          signed
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard
          title="Net change in cash"
          value={compactMoney(data?.netChange || 0)}
          subtitle={fmtAcct(data?.beginCash) + " → " + fmtAcct(data?.endCash)}
          valueClassName={moneyColor(data?.netChange || 0)}
        />
        <KPICard
          title="Net income"
          value={compactMoney(data?.netIncome || 0)}
          subtitle="Starting point of the operating section"
          valueClassName={moneyColor(data?.netIncome || 0)}
        />
        <KPICard
          title="Non-cash add-back"
          value={compactMoney(data?.depreciation || 0)}
          subtitle={
            (data?.nonCash && data.nonCash[0] && data.nonCash[0].label) ||
            "Depreciation / amortization — labeled, not buried in investing"
          }
          valueClassName={moneyColor(data?.depreciation || 0)}
        />
        <KPICard
          title="Biggest cash source"
          value={data?.source ? compactMoney(data.source.amount) : "—"}
          subtitle={data?.source ? data.source.label : "None this span"}
        />
        <KPICard
          title="Biggest cash use"
          value={data?.use ? compactMoney(Math.abs(data.use.amount)) : "—"}
          subtitle={data?.use ? data.use.label : "None this span"}
        />
      </div>

      <div className="mb-6">
        <CashFlowCompsTable comparisons={data?.comparisons} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <div className="xl:col-span-7">
          <ChartContainer title="How cash moved">
            <p className="text-[10px] text-m-text-muted mb-4">
              Each bar sits on the running cash balance. Read left to right: start, operations, investing, financing, end.
            </p>
            <Waterfall rows={data?.waterfall || []} />
          </ChartContainer>
        </div>
        <div className="xl:col-span-5">
          <ChartContainer title={prior ? "This year vs last year" : "This year"}>
            <p className="text-[10px] text-m-text-muted mb-2">
              {prior ? "Same months last year, so the comparison is apples to apples." : "Prior-year span is not in the GL yet."}
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={compare} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="name" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                  <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
                  <Legend />
                  <Bar dataKey="thisYear" name="This year" fill="#c2185b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="lastYear" name="Last year" fill="#6d2b78" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-6">
        {(data?.sections || []).filter((s: any) => s.id !== "other").map((section: any) => (
          <CashFlowSectionCard key={section.id} section={section} querySuffix={query.suffix} />
        ))}
      </div>
      {(data?.sections || []).filter((s: any) => s.id === "other" && (Math.abs(s.total) >= 0.5 || (s.lines || []).length)).map((section: any) => (
        <div key="other" className="mb-6">
          <CashFlowSectionCard section={section} querySuffix={query.suffix} />
        </div>
      ))}

      <ChartContainer title="Monthly cash">
        <p className="text-[10px] text-m-text-muted mb-2">
          Each month is its own mini statement: that month&apos;s profit and the change in the balance sheet versus the prior month.
        </p>
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data?.monthly || []} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
              <XAxis dataKey="month" tick={TICK} />
              <YAxis yAxisId="left" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
              <YAxis yAxisId="right" orientation="right" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
              <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
              <Legend />
              <Bar yAxisId="left" dataKey="net" name="Net change" fill={COLORS.in} radius={[3, 3, 0, 0]}>
                {(data?.monthly || []).map((row: any, i: number) => (
                  <Cell key={i} fill={row.net >= 0 ? COLORS.in : COLORS.out} />
                ))}
              </Bar>
              <Line yAxisId="right" type="monotone" dataKey="endCash" name="Ending cash" stroke="#14b8a6" style={{ stroke: COLORS.cash }} strokeWidth={2} dot={false} />
              <Line yAxisId="left" type="monotone" dataKey="operating" name="Operations" stroke={COLORS.operating} dot={false} />
              <Line yAxisId="left" type="monotone" dataKey="investing" name="Investing" stroke="#f59e0b" style={{ stroke: COLORS.investing }} dot={false} />
              <Line yAxisId="left" type="monotone" dataKey="financing" name="Financing" stroke={COLORS.financing} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      <p className="text-xs text-m-text-muted mt-4">
        Operating starts with net income, then non-cash add-backs (depreciation / amortization) and working capital (AR, inventory, prepaid expenses, AP, accruals). Investing is cash capex after any book write-down is reversed. Financing is debt, distributions, and equity. Income summary (IS) and retained earnings are closing accounts — they do not dump into Other. Leftover groups, when unavoidable, are named under Unexplained residual.
      </p>
      </ChartContainer>
    </div>
  );
}
