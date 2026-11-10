"use client";

/**
 * Cash-flow line drill — click any CF line for contributing accounts
 * and monthly activity. Mirrors GlStatementView toggleLine + activityHref.
 *
 * Coder 2 Phase 3. Do not add cash-tie / recon badge logic here
 * (Coder 3). Do not add consolidated/branch filters (Coder 4).
 */

import { useState } from "react";
import Link from "next/link";
import { compactMoney } from "./OpenOrderControls";
import { UiEmpty } from "./UiStates";
import {
  CF_LINE_ACCOUNTS_EMPTY,
  CF_LINE_MONTHS_EMPTY,
  cashFlowActivityHref,
} from "../lib/glCashFlowDrill";
import { fmtAcct } from "../lib/glFormat";
import { combinedChartLabel } from "../lib/combinedChartLabel";

const COLORS = {
  in: "#22c55e",
  out: "#ef4444",
};

function moneyColor(n: number) {
  if (n > 0.5) return "text-green-400";
  if (n < -0.5) return "text-red-400";
  return "text-white";
}

function lineBadge(kind: string | undefined) {
  if (kind === "noncash") return { label: "Non-cash", className: "text-teal-300 border-teal-500/40 bg-teal-500/10" };
  if (kind === "residual") return { label: "Residual", className: "text-amber-300 border-amber-500/40 bg-amber-500/10" };
  if (kind === "working_capital") return { label: "Working capital", className: "text-sky-300 border-sky-500/30 bg-sky-500/10" };
  return null;
}

function FlowRow({
  line,
  maxAbs,
  querySuffix,
}: {
  line: any;
  maxAbs: number;
  querySuffix: string;
}) {
  const [open, setOpen] = useState(false);
  const amount = Number(line.amount) || 0;
  const pct = maxAbs ? Math.min(50, (Math.abs(amount) / maxAbs) * 50) : 0;
  const badge = lineBadge(line.kind);
  const groups = Array.isArray(line.groups) ? line.groups : [];
  const showGroups = (line.kind === "residual" || line.kind === "noncash" || line.id === "ppd" || line.id === "accrexp") && groups.length;
  const accounts = Array.isArray(line.accounts) ? line.accounts : [];
  const months = Array.isArray(line.months) ? line.months : [];

  return (
    <div className="py-2.5 border-b border-m-border/40 last:border-0" data-testid={"cf-line-" + line.id}>
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            className="text-sm text-white truncate text-left hover:underline"
            data-testid={"cf-line-toggle-" + line.id}
            aria-expanded={open}
            onClick={function () {
              setOpen(!open);
            }}
          >
            {open ? "▾ " : "▸ "}
            {line.label}
          </button>
          {badge ? (
            <span className={"shrink-0 text-[9px] uppercase tracking-wide px-1.5 py-0.5 rounded-full border " + badge.className}>
              {badge.label}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className={"text-sm font-semibold tabular-nums hover:underline " + moneyColor(amount)}
          onClick={function () {
            setOpen(!open);
          }}
        >
          {compactMoney(amount)}
        </button>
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
      {open ? (
        <div className="mt-3 space-y-3 rounded-md border border-m-border/50 bg-black/20 p-3" data-testid={"cf-line-drill-" + line.id}>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-m-text-muted mb-1.5">Accounts contributing</p>
            {accounts.length ? (
              <table className="w-full text-xs" data-testid={"cf-line-accounts-" + line.id}>
                <thead className="text-[10px] uppercase tracking-wide text-m-text-muted">
                  <tr>
                    <th className="py-1 text-left font-medium">Account</th>
                    <th className="py-1 text-right font-medium">Cash impact</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map(function (acct: any) {
                    const href = acct.glNum ? cashFlowActivityHref(acct.glNum, querySuffix, acct.tenant) : "";
                    const label = combinedChartLabel(
                      { tenant: acct.tenant },
                      (acct.glNum ? acct.glNum + " · " : "") + (acct.glDesc || acct.groupCode)
                    );
                    return (
                      <tr key={(acct.tenant || "") + "|" + (acct.glNum || "") + "|" + (acct.groupCode || "")} className="border-t border-m-border/30">
                        <td className="py-1 pr-2 text-commentary">
                          {href ? (
                            <Link href={href} className="hover:text-white hover:underline">
                              {label}
                            </Link>
                          ) : (
                            <span>
                              {label}
                            </span>
                          )}
                        </td>
                        <td className={"py-1 text-right tabular-nums " + moneyColor(Number(acct.amount) || 0)}>
                          {href ? (
                            <Link href={href} className={moneyColor(Number(acct.amount) || 0)}>
                              {fmtAcct(acct.amount)}
                            </Link>
                          ) : (
                            fmtAcct(acct.amount)
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div data-testid={"cf-line-accounts-empty-" + line.id}>
                <UiEmpty>{CF_LINE_ACCOUNTS_EMPTY}</UiEmpty>
              </div>
            )}
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-m-text-muted mb-1.5">Monthly activity</p>
            {months.length ? (
              <table className="w-full text-xs" data-testid={"cf-line-months-" + line.id}>
                <thead className="text-[10px] uppercase tracking-wide text-m-text-muted">
                  <tr>
                    <th className="py-1 text-left font-medium">Month</th>
                    <th className="py-1 text-right font-medium">Cash impact</th>
                    <th className="py-1 text-right font-medium">End balance</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map(function (row: any) {
                    return (
                      <tr key={row.key} className="border-t border-m-border/30">
                        <td className="py-1 text-white">{row.month}</td>
                        <td className={"py-1 text-right tabular-nums " + moneyColor(Number(row.amount) || 0)}>
                          {fmtAcct(row.amount)}
                        </td>
                        <td className="py-1 text-right tabular-nums text-white">{fmtAcct(row.endBal)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div data-testid={"cf-line-months-empty-" + line.id}>
                <UiEmpty>{CF_LINE_MONTHS_EMPTY}</UiEmpty>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function CashFlowSectionCard({
  section,
  querySuffix,
}: {
  section: any;
  querySuffix: string;
}) {
  const total = Number(section.total) || 0;
  let maxAbs = Math.abs(total);
  for (let i = 0; i < (section.lines || []).length; i++) {
    maxAbs = Math.max(maxAbs, Math.abs(Number(section.lines[i].amount) || 0));
  }
  if (!maxAbs) maxAbs = 1;
  const residual = section.id === "other";
  const sectionColor =
    section.id === "operating" ? "#3b82f6" : section.id === "investing" ? "#f59e0b" : section.id === "financing" ? "#a855f7" : "#9e8fb8";
  return (
    <div className={"bg-m-card rounded-lg p-5 border h-full " + (residual ? "border-amber-500/40" : "border-m-border")}>
      <div className="flex items-start justify-between gap-3 mb-1">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">{section.title}</p>
          <p className={"text-2xl font-bold mt-1 " + moneyColor(total)}>{compactMoney(total)}</p>
        </div>
        <span className="text-[10px] px-2 py-1 rounded-full" style={{ background: sectionColor + "33", color: sectionColor }}>
          {residual ? "Needs a name" : total >= 0 ? "Brought in" : "Used"}
        </span>
      </div>
      <p className="text-[10px] text-m-text-muted mb-3">
        {residual
          ? "Not an invented reconciling bucket. Each leftover GL group is named so it can move onto the Coder 1 O/I/F map."
          : "Click a line for the GL accounts and monthly activity. Green is cash in. Red is cash out."}
      </p>
      {(section.lines || []).length ? (
        section.lines.map(function (line: any) {
          return <FlowRow key={line.id} line={line} maxAbs={maxAbs} querySuffix={querySuffix} />;
        })
      ) : (
        <p className="text-sm text-m-text-muted">No movement in this section.</p>
      )}
    </div>
  );
}
