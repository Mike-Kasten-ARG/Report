/**
 * Cash-flow O/I/F map — Coder 1 extension point.
 *
 * Heuristic classification lives in `cashFlowRole`. When Coder 1's GL
 * import/map lands, fill `CODER1_CASH_FLOW_ACTIVITY_MAP` and/or pass
 * `groupMap` into `buildCashFlowStatement`. Do not invent Neon columns
 * or ALTER nte_*. This module is lookup-only.
 *
 * Values:
 *   operating | investing | financing — activity section (role inferred)
 *   skip — closing / equity / cash (not a CF activity line)
 *   a CfRole string — exact role
 */

/** Mirrors `CfRole` in glCashFlow — kept here so the map has no cycle. */
export type CfMapRole =
  | "cash"
  | "income"
  | "depreciation"
  | "op_asset"
  | "op_liab"
  | "invest"
  | "finance"
  | "equity_skip"
  | "other";

export type CfActivitySection = "operating" | "investing" | "financing" | "skip";

export type CashFlowMapValue = CfMapRole | CfActivitySection;

/** groupCode → role or O/I/F activity. Keys are matched case-insensitively. */
export type CashFlowGroupMap = Record<string, CashFlowMapValue>;

/**
 * Coder 1: drop the imported GL group → O/I/F map here.
 * Empty on purpose until their import/map lands. Built-in heuristics
 * cover Inform codes (B PPD EXP, IS, ACCREXP, …) in the meantime.
 */
export const CODER1_CASH_FLOW_ACTIVITY_MAP: CashFlowGroupMap = {};

const ROLE_VALUES: Record<CfMapRole, true> = {
  cash: true,
  income: true,
  depreciation: true,
  op_asset: true,
  op_liab: true,
  invest: true,
  finance: true,
  equity_skip: true,
  other: true,
};

const ACTIVITY_VALUES: Record<CfActivitySection, true> = {
  operating: true,
  investing: true,
  financing: true,
  skip: true,
};

export function normalizeGroupCode(code: string) {
  return String(code || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
}

function indexMap(map: CashFlowGroupMap | null | undefined) {
  const out: Record<string, CashFlowMapValue> = {};
  if (!map) return out;
  const keys = Object.keys(map);
  for (let i = 0; i < keys.length; i++) {
    const key = normalizeGroupCode(keys[i]);
    if (key) out[key] = map[keys[i]];
  }
  return out;
}

export function mergeCashFlowGroupMaps(...maps: Array<CashFlowGroupMap | null | undefined>): CashFlowGroupMap {
  const out: CashFlowGroupMap = {};
  for (let i = 0; i < maps.length; i++) {
    const idx = indexMap(maps[i]);
    const keys = Object.keys(idx);
    for (let k = 0; k < keys.length; k++) out[keys[k]] = idx[keys[k]];
  }
  return out;
}

export function activityToRole(activity: CfActivitySection): CfMapRole | null {
  if (activity === "operating") return "op_asset";
  if (activity === "investing") return "invest";
  if (activity === "financing") return "finance";
  if (activity === "skip") return "equity_skip";
  return null;
}

export function parseCashFlowMapValue(value: unknown): CashFlowMapValue | null {
  const t = String(value || "")
    .trim()
    .toLowerCase();
  if (!t) return null;
  if (t === "o" || t === "ops" || t === "cfo") return "operating";
  if (t === "i" || t === "inv" || t === "cfi") return "investing";
  if (t === "f" || t === "fin" || t === "cff") return "financing";
  if (t === "skip" || t === "ignore" || t === "none") return "skip";
  if ((ROLE_VALUES as Record<string, true>)[t]) return t as CfMapRole;
  if ((ACTIVITY_VALUES as Record<string, true>)[t]) return t as CfActivitySection;
  return null;
}

/**
 * Resolve an optional Coder 1 (or caller) override for one group.
 * Returns null when the map has no entry so heuristics can run.
 */
export function lookupCashFlowGroupMap(
  groupCode: string,
  groupMap?: CashFlowGroupMap | null
): CfMapRole | null {
  const merged = mergeCashFlowGroupMaps(CODER1_CASH_FLOW_ACTIVITY_MAP, groupMap);
  const hit = merged[normalizeGroupCode(groupCode)];
  if (hit == null) return null;
  if ((ROLE_VALUES as Record<string, true>)[hit]) return hit as CfMapRole;
  if ((ACTIVITY_VALUES as Record<string, true>)[hit]) return activityToRole(hit as CfActivitySection);
  const parsed = parseCashFlowMapValue(hit);
  if (!parsed) return null;
  if ((ROLE_VALUES as Record<string, true>)[parsed]) return parsed as CfMapRole;
  return activityToRole(parsed as CfActivitySection);
}

/** Built-in Inform / wholesale codes the heuristic must never dump into Other. */
export const BUILTIN_TRUST_GROUP_CODES = {
  prepaid: ["B PPD EXP", "PPD EXP", "PPDEXP", "B PPDEXP", "PREPAID", "B PREPAID"],
  incomeSummary: ["IS", "B IS", "INCSUM", "INC SUM", "INCOME SUMMARY"],
  undeposited: ["B UNDEP", "UNDEP"],
  accrued: ["B ACCREXP", "ACCREXP"],
  accumDep: ["B ACCUM DEP", "ACCUM DEP", "ACCUMDEP", "B ACCUMDEP"],
};
