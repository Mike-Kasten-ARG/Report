import { isPlExcludeNiGroup } from "./glStatement";

export { PL_EXCLUDE_NI_GROUP_CODES as CF_EXCLUDE_NI_GROUP_CODES } from "./glStatement";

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

  // Operating — named CF lines (NI, dep, AR, inventory, prepaid, AP, accruals, …)
  PSI: "operating",
  REV: "operating",
  OPE: "operating",
  GAE: "operating",
  VEHEXP: "operating",
  LABEXP: "operating",
  OE: "operating",
  TAX: "operating",
  FREIGHT: "operating",
  MARKET: "operating",
  COS: "operating",
  COGS: "operating",
  CGS: "operating",
  DISC: "operating",
  FRTIN: "operating",
  FRTOUT: "operating",
  PAYROLL: "operating",
  SHI: "operating",
  SFI: "operating",
  INS: "operating",
  RENT: "operating",
  TAXES: "operating",
  TECH: "operating",
  OFFICE: "operating",
  MEALS: "operating",
  "BAD DEBT": "operating",
  BANKCCFEE: "operating",
  CHARITY: "operating",
  OI: "operating",
  OIE: "operating",
  INC: "operating",
  VEREBATE: "operating",
  PCGD: "operating",
  ADVEXP: "operating",
  PROFEE: "operating",
  "INV SHR": "operating",
  "INV-SHR": "operating",
  OTHCOGS: "operating",
  UTIL: "operating",
  LEASE: "operating",
  "OFF MAINT": "operating",
  "REP MAINT": "operating",
  "TR/AU/FU": "operating",
  "TR & ENT": "operating",
  AUTO: "operating",
  TOOLS: "operating",
  "ENG FEE": "operating",
  DEPR: "operating",
  DEP: "operating",
  DEPEXP: "operating",
  "DEP EXP": "operating",
  "I DEPR": "operating",
  "I AMORT": "operating",
  AMORT: "operating",
  "B ACCUM DEP": "operating",
  "ACCUM DEP": "operating",
  ACCUMDEP: "operating",
  "B ACCUMDEP": "operating",
  "B AR": "operating",
  AR: "operating",
  CC: "operating",
  "B INV": "operating",
  INV: "operating",
  INVENTORY: "operating",
  "B PPD EXP": "operating",
  "PPD EXP": "operating",
  PPDEXP: "operating",
  "B PPDEXP": "operating",
  PREPAID: "operating",
  "B PREPAID": "operating",
  "B OCA": "operating",
  OCA: "operating",
  OTHCURRAST: "operating",
  CURASTS: "operating",
  CURLIA: "operating",
  "B AP": "operating",
  AP: "operating",
  "B CCP": "operating",
  CCP: "operating",
  "B CUSTDEP": "operating",
  CUSTDEP: "operating",
  "B PRLIAB": "operating",
  PRLIAB: "operating",
  "B RENTPAY": "operating",
  RENTPAY: "operating",
  "B ACCREXP": "operating",
  ACCREXP: "operating",
  "B TAXPAY": "operating",
  TAXPAY: "operating",
  "B OTHCURLI": "operating",
  OTHCURLI: "operating",
  OTHCURLIA: "operating",

  // Investing — named CF lines (PPE, investments, other assets)
  "B PPE": "investing",
  PPE: "investing",
  FIXAST: "investing",
  FIXASTS: "investing",
  OTHASTS: "investing",
  "B OTHAST": "investing",
  OTHAST: "investing",
  OA: "investing",
  "B MKT": "investing",
  MKT: "investing",

  // Financing — named CF lines (notes, distributions, equity)
  "B NP": "financing",
  NP: "financing",
  "B STDEBT": "financing",
  STDEBT: "financing",
  "B DISTRIB": "financing",
  DISTRIB: "financing",
  "B OWNDRW": "financing",
  OWNDRW: "financing",
  "B OPBALEQ": "financing",
  OPBALEQ: "financing",
  "B ADDPIC": "financing",
  ADDPIC: "financing",
  EQUITY: "financing",
  LTLIA: "financing",

  // Closing / skip
  "B RE": "skip",
  RE: "skip",
  SE: "skip",
  IS: "skip",
  "B IS": "skip",
  INCSUM: "skip",
  "INC SUM": "skip",
  "INCOME SUMMARY": "skip",
};

const OPERATING_INCOME: Record<string, true> = {
  PSI: true,
  REV: true,
  REVENUE: true,
  SALES: true,
  OPE: true,
  GAE: true,
  VEHEXP: true,
  LABEXP: true,
  OE: true,
  TAX: true,
  FREIGHT: true,
  MARKET: true,
  OIOE: true,
  COS: true,
  COGS: true,
  CGS: true,
  DISC: true,
  FRTIN: true,
  FRTOUT: true,
  PAYROLL: true,
  SHI: true,
  SFI: true,
  INS: true,
  RENT: true,
  TAXES: true,
  TECH: true,
  OFFICE: true,
  MEALS: true,
  "BAD DEBT": true,
  BANKCCFEE: true,
  CHARITY: true,
  OI: true,
  OIE: true,
  INC: true,
  VEREBATE: true,
  PCGD: true,
  ADVEXP: true,
  PROFEE: true,
  "INV SHR": true,
  "INV-SHR": true,
  OTHCOGS: true,
  UTIL: true,
  LEASE: true,
  "OFF MAINT": true,
  "REP MAINT": true,
  "TR/AU/FU": true,
  "TR & ENT": true,
  AUTO: true,
  TOOLS: true,
  "ENG FEE": true,
};

const OPERATING_LIAB: Record<string, true> = {
  "B AP": true,
  AP: true,
  "B CCP": true,
  CCP: true,
  "B CUSTDEP": true,
  CUSTDEP: true,
  "B PRLIAB": true,
  PRLIAB: true,
  "B RENTPAY": true,
  RENTPAY: true,
  "B ACCREXP": true,
  ACCREXP: true,
  "B TAXPAY": true,
  TAXPAY: true,
  "B OTHCURLI": true,
  OTHCURLI: true,
  OTHCURLIA: true,
  CURLIA: true,
};

/** O/I/F activity → named CF line role (NI, dep, AR, AP, PPE, …). */
export function refineOperatingRole(groupCode: string): CfMapRole {
  const c = normalizeGroupCode(groupCode);
  if (!c) return "op_asset";
  if (c.indexOf("BANKCC") < 0 && (c.indexOf("DEPR") >= 0 || c.indexOf("AMORT") >= 0 || c.indexOf("ACCUM DEP") >= 0 || c.indexOf("ACCUMDEP") >= 0 || c === "DEP" || c === "DEPEXP" || c === "DEP EXP")) {
    return "depreciation";
  }
  if (OPERATING_INCOME[c]) return "income";
  if (OPERATING_LIAB[c] || c.indexOf("PAYABLE") >= 0 || c.indexOf("ACCR") >= 0) return "op_liab";
  return "op_asset";
}

/** Place an unmapped group on a named O/I/F section — never residual. */
export function namedUnmappedActivity(groupCode: string): "operating" | "investing" | "financing" {
  const c = normalizeGroupCode(groupCode);
  if (
    c.indexOf("AST") >= 0 ||
    c.indexOf("PPE") >= 0 ||
    c.indexOf("FIXED") >= 0 ||
    c.indexOf("VEHICLE") >= 0 ||
    c.indexOf("EQUIP") >= 0 ||
    c.indexOf("INVEST") >= 0 ||
    c.indexOf("SECUR") >= 0 ||
    c.indexOf("MKT") >= 0
  ) {
    return "investing";
  }
  if (
    c.indexOf("DEBT") >= 0 ||
    c.indexOf("NOTE") >= 0 ||
    c.indexOf("LOAN") >= 0 ||
    c.indexOf("MORT") >= 0 ||
    c.indexOf("DIST") >= 0 ||
    c.indexOf("DRAW") >= 0 ||
    c.indexOf("DIVID") >= 0 ||
    c.indexOf("EQUITY") >= 0 ||
    c.indexOf("CAPITAL") >= 0 ||
    c.indexOf("PIC") >= 0
  ) {
    return "financing";
  }
  return "operating";
}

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

export function mapValueToRole(value: unknown, groupCode?: string | null): CfMapRole | null {
  if (value == null) return null;
  if ((ROLE_VALUES as Record<string, true>)[value as string]) return value as CfMapRole;
  const parsed =
    (ACTIVITY_VALUES as Record<string, true>)[value as string]
      ? (value as CfActivitySection)
      : parseCashFlowMapValue(value);
  if (!parsed) return null;
  if ((ROLE_VALUES as Record<string, true>)[parsed]) return parsed as CfMapRole;
  if (parsed === "operating") return refineOperatingRole(groupCode || "");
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
    const role = mapValueToRole(merged[acct], groupCode);
    if (role) {
      return { role: role, source: "account", key: acct, value: merged[acct] };
    }
  }
  const group = normalizeGroupCode(groupCode);
  if (group) {
    const role = mapValueToRole(merged[group], groupCode);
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
  if (isPlExcludeNiGroup(groupCode)) return "equity_skip";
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
