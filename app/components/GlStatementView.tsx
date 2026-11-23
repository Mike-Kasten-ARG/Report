"use client";

/**
 * Statement surface. This lane maps STATEMENT_MONEY_COLUMNS
 * (CM / YTD / PY / budget / $/% variances). Coder 3 owns chrome,
 * mapping, and saved-layout builder — do not expand those here.
 */

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CardShell } from "./chrome";
import GlStatementPackageButton from "./GlStatementPackageButton";
import StatementChrome from "./StatementChrome";
import StatementLayoutPicker from "./StatementLayoutPicker";
import StatementReconBadge from "./StatementReconBadge";
import { UiEmpty } from "./UiStates";
import { fmtAcct, fmtPct } from "../lib/glFormat";
import {
  PL_ACTUAL_BUDGET_COLUMNS,
  parsePlColumnLayout,
  resolvePlShowBudgets,
  shouldShowMissingPriorBanner,
  formatPlReconAdminStrip,
  statementColumnDrills,
  statementColumnsFor,
  statementColumnValue,
  type BuiltStatement,
  type StatementAccountRow,
  type StatementLineRow,
  type StatementMoney,
  type StatementMoneyColumn,
} from "../lib/glStatement";
import { defaultStatementScope, statementScopeChip, type StatementScope } from "../lib/glStatementScope";
import { ownerScopeChip, statementBudgetChromeLabel } from "../lib/glCopy";

function moneyClass(n: number) {
  if (n < 0) return "text-rose-300 tabular-nums";
  return "text-white tabular-nums";
}

function ScopeBadge({
  scope,
  ownerOnly,
  ownerTag,
}: {
  scope: StatementScope;
  ownerOnly?: boolean;
  ownerTag?: string | null;
}) {
  const branch = !ownerOnly && scope.kind === "branch" && scope.applied;
  return (
    <span
      data-testid="gl-statement-scope"
      data-scope={ownerOnly ? "owner" : scope.kind}
      data-applied={scope.applied ? "1" : "0"}
      data-owner-only={ownerOnly ? "1" : "0"}
      className={
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tracking-wide " +
        (branch
          ? "bg-sky-950/50 text-sky-200 border-sky-800/60"
          : "bg-slate-800/70 text-slate-200 border-slate-600/60")
      }
    >
      {ownerOnly ? ownerScopeChip(ownerTag) : statementScopeChip(scope)}
    </span>
  );
}

function formatColumn(money: StatementMoney, col: StatementMoneyColumn) {
  const value = statementColumnValue(money, col.key);
  if (col.format === "pct") return value == null ? "—" : fmtPct(value);
  if (value == null) return "—";
  return fmtAcct(value);
}

function AmountCell({
  money,
  col,
  href,
}: {
  money: StatementMoney;
  col: StatementMoneyColumn;
  href?: string;
}) {
  const value = statementColumnValue(money, col.key);
  const text = formatColumn(money, col);
  const cls =
    "px-3 py-2 text-right " +
    (col.format === "pct" ? "text-commentary" : moneyClass(value == null ? 0 : value));
  if (href && statementColumnDrills(col) && value != null) {
    return (
      <td className={cls}>
        <Link href={href} className={"hover:underline " + moneyClass(value)}>
          {text}
        </Link>
      </td>
    );
  }
  return <td className={cls}>{text}</td>;
}

export default function GlStatementView({
  data,
  kind,
  querySuffix,
  onLayoutChange,
  dataReady = true,
}: {
  data: BuiltStatement;
  kind: "pl" | "bs";
  querySuffix: string;
  onLayoutChange?: () => void;
  dataReady?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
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

  function drillHref(line: StatementLineRow, col: StatementMoneyColumn) {
    const params = new URLSearchParams(querySuffix && querySuffix.charAt(0) === "?" ? querySuffix.slice(1) : querySuffix || "");
    params.set("kind", kind);
    params.set("stmtLine", line.id);
    params.set("col", col.key);
    return "/gl-dash/statements/variance?" + params.toString();
  }

  const scope = data.scope || defaultStatementScope();
  const colLayout = parsePlColumnLayout(data.columnLayout);
  const queryParams = new URLSearchParams(
    querySuffix && querySuffix.charAt(0) === "?" ? querySuffix.slice(1) : querySuffix || ""
  );
  const showBudgets =
    kind === "pl"
      ? resolvePlShowBudgets({
          kind: kind,
          columnLayout: colLayout,
          budgetsParam: queryParams.get("budgets"),
        })
      : true;
  const columns = statementColumnsFor({
    kind: kind,
    columnLayout: colLayout,
    showBudgets: showBudgets,
  });

  function activityHref(glNum: string, col?: StatementMoneyColumn) {
    const params = new URLSearchParams(queryParams);
    params.set("item", glNum);
    params.set("kind", kind);
    if (col && colLayout === "trailing") params.set("col", col.key);
    else params.delete("col");
    return "/gl-dash/statements/activity?" + params.toString();
  }

  const exportParams = new URLSearchParams(queryParams);
  exportParams.set("kind", kind);
  if (kind === "pl" && colLayout === "trailing") exportParams.set("colLayout", "trailing");
  else exportParams.delete("colLayout");
  if (kind === "pl") exportParams.set("budgets", showBudgets ? "1" : "0");
  else exportParams.delete("budgets");
  const exportBase = "/api/gl/statements?" + exportParams.toString();

  function pushQuery(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(queryParams);
    mutate(params);
    router.push(pathname + (params.toString() ? "?" + params.toString() : ""));
  }

  return (
    <StatementChrome
      title={data.title}
      subtitle={
        data.asOf.label +
        " · " +
        scope.label +
        " · " +
        data.layoutName +
        (data.savedLayout ? " (saved for this customer)" : "") +
        (showBudgets && data.budget && data.budget.name ? " · " + statementBudgetChromeLabel(data.budget.name) : "")
      }
      badge={
        <>
          <ScopeBadge
            scope={scope}
            ownerOnly={!!(data.budget && data.budget.ownerOnly)}
            ownerTag={data.budget && data.budget.ownerTag}
          />
          <StatementReconBadge recon={data.recon} />
        </>
      }
      actions={
        <>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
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
                const params = new URLSearchParams(
                  querySuffix && querySuffix.charAt(0) === "?" ? querySuffix.slice(1) : querySuffix || ""
                );
                params.set("year", String(year));
                params.set("month", String(period));
                router.push(pathname + "?" + params.toString());
              }}
            >
              {(data.asOf.availableYears && data.asOf.availableYears.length ? data.asOf.availableYears : [data.asOf.year]).map(
                function (year) {
                  return (data.asOf.availablePeriods || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).map(function (period) {
                    return (
                      <option key={year + "-" + period} value={year + "-" + period}>
                        FY {year} · Period {String(period).padStart(2, "0")}
                      </option>
                    );
                  });
                }
              )}
            </select>
          </label>
          {kind === "pl" ? (
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
              Column layout
              <select
                data-testid="gl-statement-col-layout"
                className="bg-m-dark border border-m-border rounded px-2 py-1 text-sm text-white min-w-[220px]"
                value={colLayout}
                onChange={function (e) {
                  const next = parsePlColumnLayout(e.target.value);
                  pushQuery(function (params) {
                    if (next === "trailing") params.set("colLayout", "trailing");
                    else {
                      params.delete("colLayout");
                      params.delete("col");
                    }
                  });
                }}
              >
                <option value="standard">Actual / YTD / Prior year</option>
                <option value="trailing">Month / YTD / Prior YTD / Last 12 months</option>
              </select>
            </label>
          ) : null}
          {kind === "pl" ? (
            <div className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-commentary">
              Budgets
              <div className="flex flex-wrap gap-1" data-testid="gl-statement-budgets" data-budgets={showBudgets ? "with" : "without"}>
                <button
                  type="button"
                  data-testid="gl-statement-budgets-without"
                  className={showBudgets ? "ui-btn" : "ui-btn-primary"}
                  aria-pressed={!showBudgets}
                  onClick={function () {
                    pushQuery(function (params) {
                      params.set("budgets", "0");
                    });
                  }}
                >
                  Without budgets
                </button>
                <button
                  type="button"
                  data-testid="gl-statement-budgets-with"
                  className={showBudgets ? "ui-btn-primary" : "ui-btn"}
                  aria-pressed={showBudgets}
                  onClick={function () {
                    pushQuery(function (params) {
                      params.set("budgets", "1");
                    });
                  }}
                >
                  With budgets
                </button>
              </div>
            </div>
          ) : null}
          <StatementLayoutPicker kind={kind} onActivated={onLayoutChange} dataReady={dataReady} />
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
      <p className="text-xs text-commentary mb-2">
        Current month is {data.asOf.label}. {scope.note} {data.recon.note} Click a variance or amount to open accounts
        and monthly activity.
        {kind === "pl" && showBudgets ? (
          <>
            {" "}
            P&L compare:{" "}
            {PL_ACTUAL_BUDGET_COLUMNS.map(function (col, i) {
              return (i ? " / " : "") + col.label;
            }).join("")}
            {data.budget && data.budget.allocated ? " · Annual budget is spread across fiscal periods P01–P12." : ""}.
          </>
        ) : kind === "pl" ? (
          " Without budgets hides Budget / Var $ / Var %."
        ) : (
          ""
        )}
      </p>
      {data.isMaster && kind === "pl" ? (
        <p className="text-xs text-amber-800 dark:text-amber-200 mb-4" data-testid="gl-statement-admin-recon-diff">
          {formatPlReconAdminStrip(data.recon)}
        </p>
      ) : (
        <div className="mb-2" />
      )}
      {showBudgets && data.budget && data.budget.missingBudgetBanner ? (
        <div
          data-testid="gl-statement-missing-budget"
          role="alert"
          className="mb-4 rounded-lg border border-amber-500/50 bg-amber-950/40 px-4 py-3 text-sm font-medium text-amber-100"
        >
          {data.budget.missingBudgetBanner}
        </div>
      ) : null}
      {shouldShowMissingPriorBanner({
        kind: kind,
        columnLayout: colLayout,
        banner: data.missingPriorBanner,
      }) ? (
        <div
          data-testid="gl-statement-missing-prior"
          role="status"
          className="mb-4 rounded-lg border border-amber-500/50 bg-amber-950/40 px-4 py-3 text-sm font-medium text-amber-100"
        >
          {data.missingPriorBanner}
        </div>
      ) : null}
      {showBudgets && data.budget && data.budget.state !== "ok" ? (
        <div className="mb-4" data-testid="gl-statement-budget-empty">
          <UiEmpty>{data.budget.message}</UiEmpty>
        </div>
      ) : null}

      <CardShell padded={false}>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-commentary" data-testid="gl-statement-columns" data-col-layout={colLayout} data-budgets={showBudgets ? "with" : "without"}>
              <tr>
                <th className="px-3 py-2 text-left font-medium">Line</th>
                {columns.map(function (col) {
                  return (
                    <th
                      key={col.key}
                      data-testid={"gl-statement-col-" + col.key}
                      className="px-3 py-2 text-right font-medium whitespace-nowrap"
                    >
                      {col.label}
                    </th>
                  );
                })}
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
                        <td colSpan={columns.length} />
                      ) : (
                        columns.map(function (col) {
                          return (
                            <AmountCell
                              key={col.key}
                              money={line.money}
                              col={col}
                              href={drillHref(line, col)}
                            />
                          );
                        })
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
                              {columns.map(function (col) {
                                const value = statementColumnValue(acct.money, col.key);
                                const text = formatColumn(acct.money, col);
                                const cls =
                                  "px-3 py-1.5 text-right text-xs " +
                                  (col.format === "pct" ? "text-commentary" : moneyClass(value == null ? 0 : value));
                                if (statementColumnDrills(col)) {
                                  return (
                                    <td key={col.key} className={cls}>
                                      <Link href={activityHref(acct.glNum, col)} className={moneyClass(value == null ? 0 : value)}>
                                        {text}
                                      </Link>
                                    </td>
                                  );
                                }
                                return (
                                  <td key={col.key} className={cls}>
                                    {text}
                                  </td>
                                );
                              })}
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
