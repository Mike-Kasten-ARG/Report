import type { CashFlowStatement } from "./glCashFlow";
import { plIncomeSummaryUnavailable, type BuiltStatement, type StatementAsOf } from "./glStatement";

export type StatementPackageMissing = "pl" | "bs" | "cf" | "periods";

export type StatementPackageReady = {
  ok: true;
  asOf: StatementAsOf;
};

export type StatementPackageBlocked = {
  ok: false;
  error: string;
  missing: StatementPackageMissing[];
};

export type StatementPackageReadiness = StatementPackageReady | StatementPackageBlocked;

function hasMoney(n: number | null | undefined) {
  return Number.isFinite(Number(n)) && Math.abs(Number(n)) >= 0.005;
}

export function statementHasDeliverableData(built: BuiltStatement | null | undefined): boolean {
  if (!built || !built.accounts || !built.accounts.length) return false;
  if (
    built.kind === "pl" &&
    built.recon &&
    built.recon.status === "incomplete" &&
    !plIncomeSummaryUnavailable(built.recon)
  ) {
    return false;
  }
  for (let i = 0; i < built.accounts.length; i++) {
    const money = built.accounts[i].money;
    if (hasMoney(money.current) || hasMoney(money.ytd) || hasMoney(money.priorYear) || hasMoney(money.last12)) return true;
  }
  for (let i = 0; i < built.lines.length; i++) {
    const line = built.lines[i];
    if (line.kind === "header" || line.kind === "spacer") continue;
    if (hasMoney(line.money.current) || hasMoney(line.money.ytd) || hasMoney(line.money.priorYear) || hasMoney(line.money.last12)) return true;
  }
  return false;
}

export function cashFlowHasDeliverableData(cf: CashFlowStatement | null | undefined): boolean {
  if (!cf) return false;
  if (
    hasMoney(cf.beginCash) ||
    hasMoney(cf.endCash) ||
    hasMoney(cf.netChange) ||
    hasMoney(cf.netIncome) ||
    hasMoney(cf.operating) ||
    hasMoney(cf.investing) ||
    hasMoney(cf.financing)
  ) {
    return true;
  }
  const sections = cf.sections || [];
  for (let i = 0; i < sections.length; i++) {
    if (hasMoney(sections[i].total)) return true;
    const lines = sections[i].lines || [];
    for (let j = 0; j < lines.length; j++) {
      if (hasMoney(lines[j].amount)) return true;
    }
  }
  return false;
}

export function statementPackageReadiness(input: {
  periodCount?: number;
  pl?: BuiltStatement | null;
  bs?: BuiltStatement | null;
  cashFlow?: CashFlowStatement | null;
}): StatementPackageReadiness {
  const missing: StatementPackageMissing[] = [];
  if (!input.periodCount) missing.push("periods");
  if (!statementHasDeliverableData(input.pl || null)) missing.push("pl");
  if (!statementHasDeliverableData(input.bs || null)) missing.push("bs");
  if (!cashFlowHasDeliverableData(input.cashFlow || null)) missing.push("cf");
  if (missing.length) {
    return { ok: false, error: statementPackageBlockMessage(missing, input.pl, input.bs), missing: missing };
  }
  const asOf = (input.pl && input.pl.asOf) || (input.bs && input.bs.asOf);
  return {
    ok: true,
    asOf: asOf || {
      year: 0,
      period: 0,
      label: "Selected period",
      explicit: false,
      availableYears: [],
      availablePeriods: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    },
  };
}

export function statementPackageBlockMessage(
  missing: StatementPackageMissing[],
  pl?: BuiltStatement | null,
  bs?: BuiltStatement | null
) {
  if (missing.indexOf("periods") >= 0) {
    return "No GL periods are available for this tenant and period. A statements PDF package was not created.";
  }
  const parts: string[] = [];
  const period = (pl && pl.asOf && pl.asOf.label) || (bs && bs.asOf && bs.asOf.label) || "the selected period";
  if (missing.indexOf("pl") >= 0) {
    parts.push("Profit & Loss has no activity for " + period);
  }
  if (missing.indexOf("bs") >= 0) {
    parts.push("Balance Sheet has no account balances for " + period);
  }
  if (missing.indexOf("cf") >= 0) {
    parts.push("Cash Flow has no statement for " + period);
  }
  return (
    "Cannot build a customer-delivery PDF package: " +
    parts.join(". ") +
    ". Choose a period with GL activity, or open the individual statement pages."
  );
}

export function statementPackageFilename(asOf: StatementAsOf | null | undefined, format?: "pdf" | "xlsx") {
  const year = asOf && asOf.year ? String(asOf.year) : "period";
  const period = asOf && asOf.period ? "P" + String(asOf.period).padStart(2, "0") : "";
  const ext = format === "xlsx" ? ".xlsx" : ".pdf";
  return "financial-statements-FY" + year + (period ? "-" + period : "") + ext;
}

export function statementPackageWorkbookFilename(asOf: StatementAsOf | null | undefined) {
  return statementPackageFilename(asOf, "xlsx");
}

export function statementPackageScopeLabel(opts: {
  tenantName?: string | null;
  companyTag?: string | null;
}) {
  const name = String(opts.tenantName || "").trim();
  const tag = String(opts.companyTag || "").trim();
  if (name && tag && name !== tag) return name + " · " + tag;
  return name || tag || "Selected tenant";
}
