"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { fmtAcct, fmtPct } from "../lib/glFormat";
import type { BuiltStatement, StatementAccountRow, StatementLineRow } from "../lib/glStatement";

function moneyClass(n: number) {
  if (n < 0) return "text-rose-300 tabular-nums";
  return "text-white tabular-nums";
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

function periodHref(querySuffix: string, year: number, period: number) {
  const params = new URLSearchParams(querySuffix && querySuffix.charAt(0) === "?" ? querySuffix.slice(1) : querySuffix || "");
  params.set("year", String(year));
  params.set("month", String(period));
  const text = params.toString();
  return text ? "?" + text : "";
}

export default function GlStatementView({
  data,
  kind,
  querySuffix,
}: {
  data: BuiltStatement;
  kind: "pl" | "bs";
  querySuffix: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    revenue: true,
    cos: true,
    opex: true,
    other: true,
    net: true,
    ca: true,
    nca: true,
    cl: true,
    ncl: true,
    eq: true,
    tie: true,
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
    const params = new URLSearchParams();
    params.set("item", glNum);
    params.set("kind", kind);
    return "/gl-dash/statements/activity?" + params.toString();
  }

  const exportParams = new URLSearchParams(querySuffix && querySuffix.charAt(0) === "?" ? querySuffix.slice(1) : querySuffix || "");
  exportParams.set("kind", kind);
  const exportBase = "/api/gl/statements?" + exportParams.toString();

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <div>
          <h1 className="text-2xl font-bold text-white">{data.title}</h1>
          <p className="text-sm text-m-text-muted mt-1">
            {data.asOf.label} · {data.layoutName}
            {data.savedLayout ? " (saved for this tenant)" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
            Accounting period
            <select
              data-testid="gl-statement-period"
              className="bg-m-dark border border-m-border rounded px-2 py-1 text-sm text-white min-w-[160px]"
              value={data.asOf.year + "-" + data.asOf.period}
              onChange={function (e) {
                const bits = String(e.target.value || "").split("-");
                const year = parseInt(bits[0], 10);
                const period = parseInt(bits[1], 10);
                if (!year || !period) return;
                router.push(pathname + periodHref(querySuffix, year, period));
              }}
            >
              {(data.asOf.availableYears.length ? data.asOf.availableYears : [data.asOf.year]).map(function (year) {
                return (data.asOf.availablePeriods || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).map(function (period) {
                  return (
                    <option key={year + "-" + period} value={year + "-" + period}>
                      FY {year} · Period {String(period).padStart(2, "0")}
                    </option>
                  );
                });
              })}
            </select>
          </label>
          <ReconBadge recon={data.recon} />
          <Link href={"/gl-dash/statements/mapping?kind=" + kind} className="ui-btn">
            Mapping
          </Link>
          <a href={exportBase + (exportBase.indexOf("?") >= 0 ? "&" : "?") + "format=xlsx"} className="ui-btn">
            Excel
          </a>
          <a href={exportBase + (exportBase.indexOf("?") >= 0 ? "&" : "?") + "format=pdf"} className="ui-btn-primary">
            PDF
          </a>
        </div>
      </div>
      <p className="text-xs text-m-text-muted mb-2">
        Current month is {data.asOf.label}. {data.recon.note} Click a number to expand accounts, then open monthly activity.
      </p>
      {data.isMaster && kind === "pl" && (data.recon.netIncome || data.recon.incomeSummary) ? (
        <p className="text-xs text-amber-200/90 mb-4" data-testid="gl-statement-admin-recon-diff">
          Admin: net income {fmtAcct(data.recon.netIncome)} vs Income Summary {fmtAcct(data.recon.incomeSummary)} ·
          difference {fmtAcct(data.recon.difference)} ({fmtPct(data.recon.differencePct, true)})
        </p>
      ) : (
        <div className="mb-4" />
      )}

      <div className="bg-m-card rounded-lg border border-m-border overflow-auto">
        <table className="w-full text-sm">
          <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-m-text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Line</th>
              <th className="px-3 py-2 text-right font-medium">Current month</th>
              <th className="px-3 py-2 text-right font-medium">YTD</th>
              <th className="px-3 py-2 text-right font-medium">Prior year</th>
              <th className="px-3 py-2 text-right font-medium">Variance</th>
              <th className="px-3 py-2 text-right font-medium">Var %</th>
            </tr>
          </thead>
          <tbody>
            {data.lines.map(function (line) {
              if (line.kind === "spacer") return null;
              if (line.id === "exclude-ni" && !line.accountCount) return null;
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
                      ? "font-semibold text-m-text-muted uppercase tracking-wide text-[11px]"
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
                        <td className="px-3 py-2 text-right text-m-text-muted">
                          {line.money.variancePct == null ? "—" : fmtPct(line.money.variancePct)}
                        </td>
                      </>
                    )}
                  </tr>
                  {showAccounts
                    ? accounts.map(function (acct) {
                        return (
                          <tr key={acct.glNum + acct.groupCode} className="border-t border-m-border/40 bg-black/20">
                            <td className="px-3 py-1.5 text-xs text-m-text-muted" style={{ paddingLeft: 44 }}>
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
                            <td className="px-3 py-1.5 text-right text-xs text-m-text-muted">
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
    </div>
  );
}
