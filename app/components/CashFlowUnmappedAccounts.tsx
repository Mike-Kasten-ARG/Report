"use client";

import { combinedChartLabel } from "../lib/combinedChartLabel";
import { fmtAcct } from "../lib/glFormat";

type UnmappedRow = {
  glNum?: string;
  glDesc?: string;
  groupCode?: string;
  groupDesc?: string;
  amount?: number;
  heuristicRole?: string;
  heuristicSection?: string;
  note?: string;
  tenant?: string;
};

function moneyColor(n: number) {
  if (n > 0.5) return "text-green-400";
  if (n < -0.5) return "text-red-400";
  return "text-white";
}

function sectionLabel(section: string) {
  if (section === "operating") return "Operating (heuristic)";
  if (section === "investing") return "Investing (heuristic)";
  if (section === "financing") return "Financing (heuristic)";
  if (section === "skip") return "Skipped (heuristic)";
  return "Unclassified";
}

export default function CashFlowUnmappedAccounts({ rows }: { rows?: UnmappedRow[] | null }) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return null;

  return (
    <div
      className="mb-6 rounded-lg border border-amber-500/40 bg-amber-500/5 p-5"
      data-testid="cf-unmapped-accounts"
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-amber-300">Unmapped GL accounts</p>
          <p className="text-lg font-semibold text-white mt-0.5">
            {list.length} account{list.length === 1 ? "" : "s"} with activity not on the O/I/F map
          </p>
        </div>
        <span className="shrink-0 text-[10px] uppercase tracking-wide px-2 py-1 rounded-full border text-amber-300 border-amber-500/40 bg-amber-500/10">
          Needs a map entry
        </span>
      </div>
      <p className="text-xs text-m-text-muted mb-3 max-w-4xl">
        These GL accounts moved this span and are not on the operating / investing / financing map. Heuristics may have
        parked them on a section so the statement can still tie — they are not silent. Add the account number or its
        group as operating, investing, or financing to clear this list.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-m-text-muted text-left">
              <th className="py-1.5 pr-3 font-medium">GL account</th>
              <th className="py-1.5 pr-3 font-medium">Description</th>
              <th className="py-1.5 pr-3 font-medium">Group</th>
              <th className="py-1.5 pr-3 font-medium">Heuristic</th>
              <th className="py-1.5 font-medium text-right">Activity</th>
            </tr>
          </thead>
          <tbody>
            {list.map(function (row, i) {
              const amount = Number(row.amount) || 0;
              const gl = String(row.glNum || "").trim() || "—";
              const group = String(row.groupCode || "").trim() || "—";
              return (
                <tr key={(row.tenant || "") + "|" + (row.glNum || "") + "|" + (row.groupCode || "") + "|" + i} className="border-t border-m-border/40">
                  <td className="py-2 pr-3 text-white font-medium tabular-nums">
                    {combinedChartLabel(row, gl)}
                  </td>
                  <td className="py-2 pr-3 text-m-text-muted truncate max-w-[220px]" title={row.glDesc || ""}>
                    {row.glDesc && row.glDesc !== row.glNum ? row.glDesc : "—"}
                  </td>
                  <td className="py-2 pr-3 text-white/80">
                    {group}
                    {row.groupDesc && row.groupDesc !== row.groupCode ? (
                      <span className="text-m-text-muted"> · {row.groupDesc}</span>
                    ) : null}
                  </td>
                  <td className="py-2 pr-3 text-amber-200/90">{sectionLabel(String(row.heuristicSection || ""))}</td>
                  <td className={"py-2 text-right tabular-nums " + moneyColor(amount)}>{fmtAcct(amount)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
