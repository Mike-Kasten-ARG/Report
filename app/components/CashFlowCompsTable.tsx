"use client";

import { CardShell } from "./chrome";
import { fmtAcct } from "../lib/glFormat";
import {
  CASH_FLOW_COMP_COLUMNS,
  cashFlowCompValue,
  type CashFlowCompLine,
  type CashFlowComparisons,
} from "../lib/glCashFlow";

function moneyClass(n: number | null) {
  if (n == null) return "text-commentary tabular-nums";
  if (n < 0) return "text-rose-300 tabular-nums";
  return "text-white tabular-nums";
}

function formatComp(line: CashFlowCompLine, key: (typeof CASH_FLOW_COMP_COLUMNS)[number]["id"]) {
  const value = cashFlowCompValue(line.money, key);
  return value == null ? "—" : fmtAcct(value);
}

export default function CashFlowCompsTable({
  comparisons,
}: {
  comparisons?: CashFlowComparisons | null;
}) {
  if (!comparisons || !comparisons.lines || !comparisons.lines.length) {
    return (
      <CardShell padded title="Month / Quarter / YTD / Prior year">
        <p data-testid="cf-comps-empty" className="text-sm text-m-text-muted">
          Cash flow comparisons are not available for this period. Amounts were not invented.
        </p>
      </CardShell>
    );
  }

  return (
    <CardShell padded={false}>
      <div className="px-4 pt-4 pb-2">
        <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Month / Quarter / YTD / Prior year</p>
        {comparisons.legend ? (
          <p className="text-xs text-m-text-muted mt-1" data-testid="cf-comps-legend">
            {comparisons.legend}
          </p>
        ) : null}
      </div>
      <div className="overflow-auto">
        <table className="w-full text-sm" data-testid="cf-comps-table">
          <thead className="bg-m-dark text-[11px] uppercase tracking-wider text-commentary">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Line</th>
              {CASH_FLOW_COMP_COLUMNS.map(function (col) {
                const present = comparisons.windows[col.id] && comparisons.windows[col.id].present;
                return (
                  <th
                    key={col.id}
                    data-testid={"cf-comps-col-" + col.id}
                    className="px-3 py-2 text-right font-medium whitespace-nowrap"
                    title={present ? comparisons.windows[col.id].label : comparisons.windows[col.id].emptyReason || col.label}
                  >
                    {col.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {comparisons.lines.map(function (line) {
              const weight =
                line.kind === "total"
                  ? "font-semibold text-white border-t border-m-border"
                  : line.kind === "subtotal"
                    ? "font-medium text-white"
                    : line.kind === "header"
                      ? "font-semibold text-commentary uppercase tracking-wide text-[11px]"
                      : "text-m-text";
              const indent = { paddingLeft: 12 + line.indent * 16 };
              return (
                <tr key={line.id} className="border-t border-m-border/60" data-testid={"cf-comps-line-" + line.id}>
                  <td className={"px-3 py-2 " + weight} style={indent}>
                    {line.label}
                  </td>
                  {line.kind === "header" ? (
                    <td colSpan={CASH_FLOW_COMP_COLUMNS.length} />
                  ) : (
                    CASH_FLOW_COMP_COLUMNS.map(function (col) {
                      const value = cashFlowCompValue(line.money, col.id);
                      return (
                        <td key={col.id} className={"px-3 py-2 text-right " + moneyClass(value)}>
                          {formatComp(line, col.id)}
                        </td>
                      );
                    })
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {comparisons.missingNote ? (
        <p data-testid="cf-comps-missing" className="px-4 py-3 text-xs text-m-text-muted">
          {comparisons.missingNote}
        </p>
      ) : null}
    </CardShell>
  );
}
