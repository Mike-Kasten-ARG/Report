"use client";

import { useSearchParams } from "next/navigation";
import { querySuffix } from "./auth/tenantFilter";
import { useInvoiceQuery } from "./useInvoiceQuery";

function parseGroups(searchParams: URLSearchParams) {
  const out: string[] = [];
  const all = searchParams.getAll("group");
  for (let i = 0; i < all.length; i++) {
    const chunks = String(all[i] || "").split(",");
    for (let j = 0; j < chunks.length; j++) {
      const t = chunks[j].trim();
      if (t && t !== "all" && out.indexOf(t) < 0) out.push(t);
    }
  }
  return out;
}

function groupLabel(selected: string[]) {
  if (!selected.length) return "All groups";
  if (selected.length === 1) return selected[0];
  if (selected.length === 2) return selected[0] + ", " + selected[1];
  return selected.length + " groups";
}

export function useGlQuery() {
  const base = useInvoiceQuery();
  const searchParams = useSearchParams();
  const report = searchParams.get("report") || "";
  const groups = parseGroups(searchParams);
  const group = groups.join(",");
  const item = searchParams.get("item") || "";
  const cal = searchParams.get("cal") || "";
  const periodKey = searchParams.get("periodKey") || "";
  const colLayout = searchParams.get("colLayout") || "";
  const col = searchParams.get("col") || "";
  const budgets = searchParams.get("budgets") || "";
  const whatIf = searchParams.get("whatIf") || "";

  const params = new URLSearchParams();
  if (base.year) params.set("year", base.year);
  if (base.month) params.set("month", base.month);
  if (base.branch) params.set("branch", base.branch);
  if (cal) params.set("cal", cal);
  if (periodKey) params.set("periodKey", periodKey);
  if (report) params.set("report", report);
  if (groups.length) params.set("group", group);
  if (item) params.set("item", item);
  if (colLayout) params.set("colLayout", colLayout);
  if (col && colLayout === "trailing") params.set("col", col);
  if (budgets) params.set("budgets", budgets);
  if (whatIf) params.set("whatIf", whatIf);
  return {
    ...base,
    report,
    group,
    groups,
    groupLabel: groupLabel(groups),
    item,
    suffix: querySuffix(params, base.tenantId),
    hrefSuffix: querySuffix(params, base.tenantId),
  };
}
