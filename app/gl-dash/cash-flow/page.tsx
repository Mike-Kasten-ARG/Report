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
import CashFlowCompsTable from "../../components/CashFlowCompsTable";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const COLORS = {
  cash: "#14b8a6",
  operating: "#3b82f6",
  investing: "#f59e0b",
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

function sectionColor(id: string) {
  if (id === "operating") return COLORS.operating;
  if (id === "investing") return COLORS.investing;
  if (id === "financing") return COLORS.financing;
  if (id === "cash") return COLORS.cash;
  return COLORS.other;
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

function lineBadge(kind: string | undefined) {
  if (kind === "noncash") return { label: "Non-cash", className: "text-teal-300 border-teal-500/40 bg-teal-500/10" };
  if (kind === "residual") return { label: "Residual", className: "text-amber-300 border-amber-500/40 bg-amber-500/10" };
  if (kind === "working_capital") return { label: "Working capital", className: "text-sky-300 border-sky-500/30 bg-sky-500/10" };
  return null;
}

function FlowRow({ line, maxAbs }: { line: any; maxAbs: number }) {
  const amount = Number(line.amount) || 0;
  const pct = maxAbs ? Math.min(50, (Math.abs(amount) / maxAbs) * 50) : 0;
  const badge = lineBadge(line.kind);
  const groups = Array.isArray(line.groups) ? line.groups : [];
  const showGroups = (line.kind === "residual" || line.kind === "noncash" || line.id === "ppd" || line.id === "accrexp") && groups.length;
  return (
    <div className="py-2.5 border-b border-m-border/40 last:border-0">
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <p className="text-sm text-white truncate">{line.label}</p>
          {badge ? (
            <span className={"shrink-0 text-[9px] uppercase tracking-wide px-1.5 py-0.5 rounded-full border " + badge.className}>
              {badge.label}
            </span>
          ) : null}
        </div>
        <p className={"text-sm font-semibold tabular-nums " + moneyColor(amount)}>{compactMoney(amount)}</p>
      </div>
      <div className="h-2.5 rounded-full bg-[#1a1226] relative">
        <div className="absolute left-1/2 top-0 h-full w-px bg-white/25" />
        {amount >= 0 ? (
          <div className="absolute top-0 h-full rounded-r-full" style={{ left: "50%", width: pct + "%", background: COLORS.in }} />
        ) : (
          <div className="absolute top-0 h-full rounded-l-full" style={{ right: "50%", width: pct + "%", background: COLORS.out }} />
        )}
      </div>
      {line.hint ? <p className="text-[10px] text-m-text-muted mt-1">{line.hint}</p> : null}
      {showGroups ? (
        <ul className="mt-1.5 space-y-0.5">
          {groups.map(function (g: any) {
            return (
              <li key={g.code} className="flex justify-between gap-3 text-[10px] text-m-text-muted">
                <span className="truncate">
                  <span className="text-white/70">{g.code}</span>
                  {g.desc && g.desc !== g.code ? " · " + g.desc : ""}
                </span>
                <span className={"tabular-nums " + moneyColor(Number(g.amount) || 0)}>{fmtAcct(g.amount)}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function SectionCard({ section }: { section: any }) {
  const total = Number(section.total) || 0;
  let maxAbs = Math.abs(total);
  for (let i = 0; i < (section.lines || []).length; i++) {
    maxAbs = Math.max(maxAbs, Math.abs(Number(section.lines[i].amount) || 0));
  }
  if (!maxAbs) maxAbs = 1;
  const residual = section.id === "other";
  return (
    <div className={"bg-m-card rounded-lg p-5 border h-full " + (residual ? "border-amber-500/40" : "border-m-border")}>
      <div className="flex items-start justify-between gap-3 mb-1">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">{section.title}</p>
          <p className={"text-2xl font-bold mt-1 " + moneyColor(total)}>{compactMoney(total)}</p>
        </div>
        <span className="text-[10px] px-2 py-1 rounded-full" style={{ background: sectionColor(section.id) + "33", color: sectionColor(section.id) }}>
          {residual ? "Needs a name" : verb(total)}
        </span>
      </div>
      <p className="text-[10px] text-m-text-muted mb-3">
        {residual
          ? "Not an invented reconciling bucket. Each leftover GL group is named so it can move onto the Coder 1 O/I/F map."
          : "Green is cash in. Red is cash out. Bars grow from the center."}
      </p>
      {(section.lines || []).length ? (
        section.lines.map((line: any) => <FlowRow key={line.id} line={line} maxAbs={maxAbs} />)
      ) : (
        <p className="text-sm text-m-text-muted">No movement in this section.</p>
      )}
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
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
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
          <SectionCard key={section.id} section={section} />
        ))}
      </div>
      {(data?.sections || []).filter((s: any) => s.id === "other" && (Math.abs(s.total) >= 0.5 || (s.lines || []).length)).map((section: any) => (
        <div key="other" className="mb-6">
          <SectionCard section={section} />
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
              <Bar yAxisId="left" dataKey="net" name="Net change" radius={[3, 3, 0, 0]}>
                {(data?.monthly || []).map((row: any, i: number) => (
                  <Cell key={i} fill={row.net >= 0 ? COLORS.in : COLORS.out} />
                ))}
              </Bar>
              <Line yAxisId="right" type="monotone" dataKey="endCash" name="Ending cash" stroke={COLORS.cash} strokeWidth={2} dot={false} />
              <Line yAxisId="left" type="monotone" dataKey="operating" name="Operations" stroke={COLORS.operating} dot={false} />
              <Line yAxisId="left" type="monotone" dataKey="investing" name="Investing" stroke={COLORS.investing} dot={false} />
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
