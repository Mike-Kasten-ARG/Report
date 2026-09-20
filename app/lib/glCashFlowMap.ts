/**
 * Cash-flow O/I/F map — configurable GL account / group → activity.
 *
 * Keys are Inform group codes or GL account numbers (`glNum`). Matched
 * case-insensitively. Caller `{ groupMap }` on `buildCashFlowStatement`
 * overrides this table. Do not invent Neon columns or ALTER nte_*.
 *
 * Values:
 *   operating | investing | financing — activity section (role inferred)
 *   skip — closing / equity (not a CF activity line)
 *   a CfRole string — exact role (cash, income, depreciation, …)
 *
 * Heuristics in `cashFlowRole` still classify leftovers so the statement
 * can tie, but accounts with activity that miss this map are listed —
 * never silent heuristics-only.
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

/** groupCode or glNum → role or O/I/F activity. Keys are matched case-insensitively. */
export type CashFlowGroupMap = Record<string, CashFlowMapValue>;

export type CashFlowMapHit = {
  role: CfMapRole;
  source: "account" | "group";
  key: string;
  value: CashFlowMapValue;
};

export type CashFlowMapSection = "operating" | "investing" | "financing" | "skip" | "residual";

/**
 * Inform / wholesale GL group → cash-flow activity.
 * Account numbers (`glNum`) may be added here or passed in `{ groupMap }`.
 */
export const CODER1_CASH_FLOW_ACTIVITY_MAP: CashFlowGroupMap = {
  // Cash — explained by the statement, not an O/I/F line
  "B CASH": "cash",
  CASH: "cash",
  BANK: "cash",
  "B UNDEP": "cash",
  UNDEP: "cash",

  // P&L → operating via net income
  PSI: "income",
  COS: "income",
  COGS: "income",
  CGS: "income",
  DISC: "income",
  FRTIN: "income",
  FRTOUT: "income",
  PAYROLL: "income",
  SHI: "income",
  SFI: "income",
  INS: "income",
  RENT: "income",
  TAXES: "income",
  TECH: "income",
  OFFICE: "income",
  MEALS: "income",
  "BAD DEBT": "income",
  BANKCCFEE: "income",
  CHARITY: "income",
  OI: "income",
  OIE: "income",
  INC: "income",
  VEREBATE: "income",
  PCGD: "income",
  ADVEXP: "income",
  PROFEE: "income",
  "INV SHR": "income",
  "INV-SHR": "income",
  OTHCOGS: "income",
  UTIL: "income",
  LEASE: "income",
  "OFF MAINT": "income",
  "REP MAINT": "income",
  "TR/AU/FU": "income",
  "TR & ENT": "income",
  AUTO: "income",
  TOOLS: "income",
  "ENG FEE": "income",

  // Depreciation / amortization
  DEPR: "depreciation",
  DEP: "depreciation",
  DEPEXP: "depreciation",
  "DEP EXP": "depreciation",
  "I DEPR": "depreciation",
  "I AMORT": "depreciation",
  AMORT: "depreciation",
  "B ACCUM DEP": "depreciation",
  "ACCUM DEP": "depreciation",
  ACCUMDEP: "depreciation",
  "B ACCUMDEP": "depreciation",

  // Operating assets
  "B AR": "op_asset",
  AR: "op_asset",
  CC: "op_asset",
  "B INV": "op_asset",
  INV: "op_asset",
  INVENTORY: "op_asset",
  "B PPD EXP": "op_asset",
  "PPD EXP": "op_asset",
  PPDEXP: "op_asset",
  "B PPDEXP": "op_asset",
  PREPAID: "op_asset",
  "B PREPAID": "op_asset",
  "B OCA": "op_asset",
  OCA: "op_asset",
  OTHCURRAST: "op_asset",

  // Operating liabilities
  "B AP": "op_liab",
  AP: "op_liab",
  "B CCP": "op_liab",
  CCP: "op_liab",
  "B CUSTDEP": "op_liab",
  CUSTDEP: "op_liab",
  "B PRLIAB": "op_liab",
  PRLIAB: "op_liab",
  "B RENTPAY": "op_liab",
  RENTPAY: "op_liab",
  "B ACCREXP": "op_liab",
  ACCREXP: "op_liab",
  "B TAXPAY": "op_liab",
  TAXPAY: "op_liab",
  "B OTHCURLI": "op_liab",
  OTHCURLI: "op_liab",
  OTHCURLIA: "op_liab",

  // Investing
  "B PPE": "invest",
  PPE: "invest",
  FIXAST: "invest",
  "B OTHAST": "invest",
  OTHAST: "invest",
  OA: "invest",
  "B MKT": "invest",
  MKT: "invest",

  // Financing
  "B NP": "finance",
  NP: "finance",
  "B STDEBT": "finance",
  STDEBT: "finance",
  "B DISTRIB": "finance",
  DISTRIB: "finance",
  "B OWNDRW": "finance",
  OWNDRW: "finance",
  "B OPBALEQ": "finance",
  OPBALEQ: "finance",
  "B ADDPIC": "finance",
  ADDPIC: "finance",
  EQUITY: "finance",

  // Closing / skip
  "B RE": "skip",
  RE: "skip",
  IS: "skip",
  "B IS": "skip",
  INCSUM: "skip",
  "INC SUM": "skip",
  "INCOME SUMMARY": "skip",
};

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

export function mapValueToRole(value: unknown): CfMapRole | null {
  if (value == null) return null;
  if ((ROLE_VALUES as Record<string, true>)[value as string]) return value as CfMapRole;
  if ((ACTIVITY_VALUES as Record<string, true>)[value as string]) {
    return activityToRole(value as CfActivitySection);
  }
  const parsed = parseCashFlowMapValue(value);
  if (!parsed) return null;
  if ((ROLE_VALUES as Record<string, true>)[parsed]) return parsed as CfMapRole;
  return activityToRole(parsed as CfActivitySection);
}

export function resolvedCashFlowMap(groupMap?: CashFlowGroupMap | null): CashFlowGroupMap {
  return mergeCashFlowGroupMaps(CODER1_CASH_FLOW_ACTIVITY_MAP, groupMap);
}

/**
 * Resolve an explicit map entry. Account number wins over group.
 * Returns null when neither key is mapped so heuristics can run.
 */
export function resolveCashFlowMapEntry(
  groupCode: string,
  groupMap?: CashFlowGroupMap | null,
  glNum?: string | null
): CashFlowMapHit | null {
  const merged = resolvedCashFlowMap(groupMap);
  const acct = normalizeGroupCode(glNum || "");
  if (acct) {
    const role = mapValueToRole(merged[acct]);
    if (role) {
      return { role: role, source: "account", key: acct, value: merged[acct] };
    }
  }
  const group = normalizeGroupCode(groupCode);
  if (group) {
    const role = mapValueToRole(merged[group]);
    if (role) {
      return { role: role, source: "group", key: group, value: merged[group] };
    }
  }
  return null;
}

export function isCashFlowMapped(
  groupCode: string,
  groupMap?: CashFlowGroupMap | null,
  glNum?: string | null
): boolean {
  return !!resolveCashFlowMapEntry(groupCode, groupMap, glNum);
}

/**
 * Resolve an optional Coder 1 (or caller) override for one group / account.
 * Returns null when the map has no entry so heuristics can run.
 */
export function lookupCashFlowGroupMap(
  groupCode: string,
  groupMap?: CashFlowGroupMap | null,
  glNum?: string | null
): CfMapRole | null {
  const hit = resolveCashFlowMapEntry(groupCode, groupMap, glNum);
  return hit ? hit.role : null;
}

export function cashFlowRoleSection(role: CfMapRole | string | null | undefined): CashFlowMapSection {
  if (role === "income" || role === "depreciation" || role === "op_asset" || role === "op_liab") {
    return "operating";
  }
  if (role === "invest") return "investing";
  if (role === "finance") return "financing";
  if (role === "cash" || role === "equity_skip") return "skip";
  return "residual";
}

/** Built-in Inform / wholesale codes the heuristic must never dump into Other. */
export const BUILTIN_TRUST_GROUP_CODES = {
  prepaid: ["B PPD EXP", "PPD EXP", "PPDEXP", "B PPDEXP", "PREPAID", "B PREPAID"],
  incomeSummary: ["IS", "B IS", "INCSUM", "INC SUM", "INCOME SUMMARY"],
  undeposited: ["B UNDEP", "UNDEP"],
  accrued: ["B ACCREXP", "ACCREXP"],
  accumDep: ["B ACCUM DEP", "ACCUM DEP", "ACCUMDEP", "B ACCUMDEP"],
};
