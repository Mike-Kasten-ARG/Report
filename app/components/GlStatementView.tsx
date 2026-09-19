"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { CardShell } from "./chrome";
import GlStatementPackageButton from "./GlStatementPackageButton";
import StatementChrome from "./StatementChrome";
import StatementLayoutPicker from "./StatementLayoutPicker";
import { fmtAcct, fmtPct } from "../lib/glFormat";
import type { BuiltStatement, StatementAccountRow, StatementLineRow } from "../lib/glStatement";
import { defaultStatementScope, statementScopeChip, type StatementScope } from "../lib/glStatementScope";

function moneyClass(n: number) {
  if (n < 0) return "text-rose-300 tabular-nums";
  return "text-white tabular-nums";
}

function ScopeBadge({ scope }: { scope: StatementScope }) {
  const branch = scope.kind === "branch" && scope.applied;
  return (
    <span
      data-testid="gl-statement-scope"
      data-scope={scope.kind}
      data-applied={scope.applied ? "1" : "0"}
      className={
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tracking-wide " +
        (branch
          ? "bg-sky-950/50 text-sky-200 border-sky-800/60"
          : "bg-slate-800/70 text-slate-200 border-slate-600/60")
      }
    >
      {statementScopeChip(scope)}
    </span>
  );
}

function ReconBadge({ recon }: { recon: BuiltStatement["recon"] }) {
  const ok = recon.status === "reconciled";
  return (
    <span
      data-testid="gl-statement-recon-badge"
      className={
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide " +
        (ok
          ? "bg-emerald-950/50 text-emerald-200 border-emerald-800/60"
          : recon.status === "incomplete"
            ? "bg-slate-800/70 text-slate-200 border-slate-600/60"
            : "bg-amber-950/50 text-amber-200 border-amber-800/60")
      }
    >
      {recon.label}
    </span>
  );
}

function AmountLink({
  value,
  href,
}: {
  value: number;
  href: string;
}) {
  return (
    <Link href={href} className={"hover:underline " + moneyClass(value)}>
      {fmtAcct(value)}
    </Link>
  );
}

export default function GlStatementView({
  data,
  kind,
  querySuffix,
  onLayoutChange,
}: {
  data: BuiltStatement;
  kind: "pl" | "bs";
  querySuffix: string;
  onLayoutChange?: () => void;
}) {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(function () {
    const next: Record<string, boolean> = {};
    for (let i = 0; i < data.sections.length; i++) next[data.sections[i].id] = true;
    return next;
  });
  const [openLines, setOpenLines] = useState<Record<string, boolean>>({});

  const accountsByLine = useMemo(function () {
    const map: Record<string, StatementAccountRow[]> = {};
    for (let i = 0; i < data.accounts.length; i++) {
      const row = data.accounts[i];
      if (!map[row.lineId]) map[row.lineId] = [];
      map[row.lineId].push(row);
    }
    return map;
  }, [data.accounts]);

  function toggleSection(id: string) {
    setOpenSections(function (prev) {
      return Object.assign({}, prev, { [id]: !prev[id] });
    });
  }

  function toggleLine(id: string) {
    setOpenLines(function (prev) {
      return Object.assign({}, prev, { [id]: !prev[id] });
    });
  }

  function drillHref(line: StatementLineRow) {
    const qs = querySuffix || "";
    const join = qs.indexOf("?") >= 0 ? "&" : "?";
    return "/gl-dash/statements/" + (kind === "bs" ? "bs" : "pl") + qs + join + "line=" + encodeURIComponent(line.id);
  }

  function activityHref(glNum: string) {
    const params = new URLSearchParams(querySuffix && querySuffix.charAt(0) === "?" ? querySuffix.slice(1) : querySuffix || "");
    params.set("item", glNum);
    params.set("kind", kind);
    return "/gl-dash/statements/activity?" + params.toString();
  }

  const scope = data.scope || defaultStatementScope();
  const exportParams = new URLSearchParams(querySuffix && querySuffix.charAt(0) === "?" ? querySuffix.slice(1) : querySuffix || "");
  exportParams.set("kind", kind);
  const exportBase = "/api/gl/statements?" + exportParams.toString();

  return (
    <StatementChrome
      title={data.title}
      subtitle={
        data.asOf.label +
        " · " +
        scope.label +
        " · " +
        data.layoutName +
        (data.savedLayout ? " (saved for this customer)" : "")
      }
      badge={
        <>
          <ScopeBadge scope={scope} />
          <ReconBadge recon={data.recon} />
        </>
      }
      actions={
        <>
          <StatementLayoutPicker kind={kind} onActivated={onLayoutChange} />
          <Link href={"/gl-dash/statements/mapping?kind=" + kind} className="ui-btn">
            Mapping
          </Link>
          <a href={exportBase + (exportBase.indexOf("?") >= 0 ? "&" : "?") + "format=xlsx"} className="ui-btn">
            Excel
          </a>
          <a href={exportBase + (exportBase.indexOf("?") >= 0 ? "&" : "?") + "format=pdf"} className="ui-btn">
            PDF
          </a>
          <GlStatementPackageButton querySuffix={querySuffix} />
        </>
      }
    >
      <p className="text-xs text-commentary mb-4">
        {scope.note} {data.recon.note} Click a number to expand accounts, then open monthly activity.
      </p>

      <CardShell padded={false}>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-commentary">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Line</th>
                <th className="px-3 py-2 text-right font-medium">Current Month</th>
                <th className="px-3 py-2 text-right font-medium">YTD</th>
                <th className="px-3 py-2 text-right font-medium">Prior Year</th>
                <th className="px-3 py-2 text-right font-medium">Variance</th>
                <th className="px-3 py-2 text-right font-medium">Var %</th>
              </tr>
            </thead>
            <tbody>
              {data.lines.map(function (line) {
                if (line.kind === "spacer") return null;
                if (line.kind !== "header" && line.kind !== "total" && !openSections[line.sectionId] && line.kind !== "subtotal") {
                  return null;
                }
                const accounts = accountsByLine[line.id] || [];
                const showAccounts = openLines[line.id] && accounts.length > 0;
                const indent = { paddingLeft: 12 + line.indent * 16 };
                const weight =
                  line.kind === "total"
                    ? "font-semibold text-white border-t border-m-border"
                    : line.kind === "subtotal"
                      ? "font-medium text-white"
                      : line.kind === "header"
                        ? "font-semibold text-commentary uppercase tracking-wide text-[11px]"
                        : "text-m-text";
                return (
                  <Fragment key={line.id}>
                    <tr className="border-t border-m-border/60" data-testid={"gl-statement-line-" + line.id}>
                      <td className={"px-3 py-2 " + weight} style={indent}>
                        {line.kind === "header" ? (
                          <button type="button" className="hover:text-white" onClick={function () { toggleSection(line.sectionId); }}>
                            {openSections[line.sectionId] === false ? "▸ " : "▾ "}
                            {line.label}
                          </button>
                        ) : line.kind === "line" && accounts.length ? (
                          <button type="button" className="hover:text-white" onClick={function () { toggleLine(line.id); }}>
                            {openLines[line.id] ? "▾ " : "▸ "}
                            {line.label}
                          </button>
                        ) : (
                          line.label
                        )}
                      </td>
                      {line.kind === "header" ? (
                        <td colSpan={5} />
                      ) : (
                        <>
                          <td className="px-3 py-2 text-right">
                            <AmountLink value={line.money.current} href={drillHref(line)} />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <AmountLink value={line.money.ytd} href={drillHref(line)} />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <AmountLink value={line.money.priorYear} href={drillHref(line)} />
                          </td>
                          <td className={"px-3 py-2 text-right " + moneyClass(line.money.variance)}>{fmtAcct(line.money.variance)}</td>
                          <td className="px-3 py-2 text-right text-commentary">
                            {line.money.variancePct == null ? "—" : fmtPct(line.money.variancePct)}
                          </td>
                        </>
                      )}
                    </tr>
                    {showAccounts
                      ? accounts.map(function (acct) {
                          return (
                            <tr key={acct.glNum + acct.groupCode} className="border-t border-m-border/40 bg-black/20">
                              <td className="px-3 py-1.5 text-xs text-commentary" style={{ paddingLeft: 44 }}>
                                <Link href={activityHref(acct.glNum)} className="hover:text-white hover:underline">
                                  {acct.glNum} · {acct.glDesc || acct.groupCode}
                                </Link>
                              </td>
                              <td className="px-3 py-1.5 text-right text-xs">
                                <Link href={activityHref(acct.glNum)} className={moneyClass(acct.money.current)}>
                                  {fmtAcct(acct.money.current)}
                                </Link>
                              </td>
                              <td className="px-3 py-1.5 text-right text-xs">
                                <Link href={activityHref(acct.glNum)} className={moneyClass(acct.money.ytd)}>
                                  {fmtAcct(acct.money.ytd)}
                                </Link>
                              </td>
                              <td className="px-3 py-1.5 text-right text-xs">{fmtAcct(acct.money.priorYear)}</td>
                              <td className={"px-3 py-1.5 text-right text-xs " + moneyClass(acct.money.variance)}>
                                {fmtAcct(acct.money.variance)}
                              </td>
                              <td className="px-3 py-1.5 text-right text-xs text-commentary">
                                {acct.money.variancePct == null ? "—" : fmtPct(acct.money.variancePct)}
                              </td>
                            </tr>
                          );
                        })
                      : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardShell>
    </StatementChrome>
  );
}
