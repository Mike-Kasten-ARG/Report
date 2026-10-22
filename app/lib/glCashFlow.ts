// @ts-nocheck
import { formatMoneyCompact } from "./format/display";
import { latestActualsMonthKey } from "./glAsOf";
import {
  cashFlowRoleSection,
  isCashFlowMapped,
  lookupCashFlowGroupMap,
  namedUnmappedActivity,
  normalizeGroupCode,
  type CashFlowGroupMap,
  type CashFlowMapSection,
} from "./glCashFlowMap";
import {
  classifyGroup,
  monthKey,
  monthLabel,
  naturalBalance,
  type GlPeriod,
} from "./glLib";
import { isPlExcludeNiGroup } from "./glStatement";
import {
  classifyGlBooksVariance,
  glBooksStatusLabel,
  glBooksVariance,
  type DollarReconStatus,
} from "./importDollarRecon";

export type CfRole =
  | "cash"
  | "income"
  | "depreciation"
  | "op_asset"
  | "op_liab"
  | "invest"
  | "finance"
  | "equity_skip"
  | "other";

export type CfLineKind = "income" | "noncash" | "working_capital" | "investing" | "financing" | "residual";

/** GL accounts that roll into a cash-flow line. Coder 2 line drill — not recon. */
export type CfLineAccount = {
  glNum: string;
  glDesc: string;
  groupCode: string;
  groupDesc: string;
  amount: number;
  begin: number;
  end: number;
  /** Combined fan-out only. Same GL number can exist on more than one tenant. */
  tenant?: string;
};

/** Monthly cash impact for the accounts on a CF line. */
export type CfLineMonthRow = {
  key: string;
  month: string;
  amount: number;
  endBal: number;
};

export type CfLine = {
  id: string;
  label: string;
  hint: string;
  amount: number;
  begin: number;
  end: number;
  groups: { code: string; desc: string; amount: number }[];
  /** Trust cue for the UI / PDF. Optional so saved-layout fixtures stay valid. */
  kind?: CfLineKind;
  /** Accounts contributing to this line (Phase 3 CF drill). */
  accounts?: CfLineAccount[];
  /** Monthly cash activity for those accounts. Attached by glCashFlowDrill. */
  months?: CfLineMonthRow[];
};

export type CfNonCashItem = {
  id: string;
  label: string;
  amount: number;
  hint: string;
};

export type CfUnmappedAccount = {
  glNum: string;
  glDesc: string;
  groupCode: string;
  groupDesc: string;
  amount: number;
  heuristicRole: CfRole;
  heuristicSection: CashFlowMapSection;
  note: string;
  /** Combined fan-out only. Omitted for a single tenant. */
  tenant?: string;
};

export type CfTrust = {
  residual: number;
  residualNote: string;
  unmappedGroups: { code: string; desc: string; amount: number }[];
  unmappedAccounts: CfUnmappedAccount[];
  classifiedGroupCount: number;
  skippedClosing: { code: string; desc: string; amount: number }[];
};

export type CfSection = {
  id: "operating" | "investing" | "financing" | "other";
  title: string;
  total: number;
  lines: CfLine[];
};

export type CfWaterfallRow = {
  name: string;
  kind: "total" | "change";
  section: string;
  start: number;
  end: number;
  value: number;
};

export type CfMonthRow = {
  key: string;
  month: string;
  operating: number;
  investing: number;
  financing: number;
  other: number;
  net: number;
  endCash: number;
};

export type CashFlowCompKey = "month" | "quarter" | "ytd" | "priorYear";

export type CashFlowCompMoney = {
  month: number | null;
  quarter: number | null;
  ytd: number | null;
  priorYear: number | null;
};

export type CashFlowCompColumn = {
  id: CashFlowCompKey;
  label: string;
  pdfLabel: string;
};

export const CASH_FLOW_COMP_COLUMNS: CashFlowCompColumn[] = [
  { id: "month", label: "Month", pdfLabel: "Mo" },
  { id: "quarter", label: "Quarter", pdfLabel: "Q" },
  { id: "ytd", label: "YTD", pdfLabel: "YTD" },
  { id: "priorYear", label: "Prior year", pdfLabel: "PY" },
];

export type CashFlowCompLine = {
  id: string;
  label: string;
  kind: "header" | "line" | "subtotal" | "total";
  sectionId: string;
  indent: number;
  money: CashFlowCompMoney;
};

export type CashFlowCompWindow = {
  key: CashFlowCompKey;
  label: string;
  asOf: string | null;
  beginLabel: string | null;
  present: boolean;
  emptyReason: string | null;
};

export type CashFlowComparisons = {
  columns: CashFlowCompColumn[];
  windows: Record<CashFlowCompKey, CashFlowCompWindow>;
  lines: CashFlowCompLine[];
  legend: string;
  missingNote: string | null;
};

/** Same shape as P&L / BS StatementRecon — beginning + activity vs ending cash. */
export type CfCashRecon = {
  status: DollarReconStatus;
  label: string;
  note: string;
};

export type CashFlowStatement = {
  year: number;
  priorYear: number;
  asOf: string;
  asOfLabel: string;
  beginKey: string;
  beginLabel: string;
  beginCash: number;
  endCash: number;
  /** Classified O + I + F only. Residual is not period activity. */
  periodActivity: number;
  /** beginCash + periodActivity */
  impliedEndCash: number;
  netChange: number;
  operating: number;
  investing: number;
  financing: number;
  other: number;
  netIncome: number;
  depreciation: number;
  ties: boolean;
  tieDiff: number;
  recon: CfCashRecon;
  story: string;
  source: { label: string; amount: number } | null;
  use: { label: string; amount: number } | null;
  nonCash?: CfNonCashItem[];
  trust?: CfTrust;
  sections: CfSection[];
  waterfall: CfWaterfallRow[];
  monthly: CfMonthRow[];
  prior: {
    asOf: string;
    beginCash: number;
    endCash: number;
    netChange: number;
    operating: number;
    investing: number;
    financing: number;
    other: number;
  } | null;
  comparisons: CashFlowComparisons;
};

type GroupAcc = {
  code: string;
  desc: string;
  role: CfRole;
  side: "debit" | "credit";
  statement: string;
  endBal: number;
  amount: number;
};

type AccountAcc = {
  glNum: string;
  glDesc: string;
  groupCode: string;
  groupDesc: string;
  role: CfRole;
  mapped: boolean;
  side: "debit" | "credit";
  statement: string;
  endBal: number;
  amount: number;
};

type MonthSnap = {
  key: string;
  cash: number;
  groups: Record<string, GroupAcc>;
  accounts: Record<string, AccountAcc>;
};

function accountKey(glNum: string, groupCode: string) {
  return String(glNum || "").trim() + "|" + normalizeGroupCode(groupCode);
}

function unmappedAccountNote(role: CfRole) {
  const section = cashFlowRoleSection(role);
  if (section === "residual") {
    return "Has activity this span but is not on the O/I/F map. Heuristic could not classify it — leftover until CODER1_CASH_FLOW_ACTIVITY_MAP (or groupMap) names this account.";
  }
  return (
    "Has activity this span but is not on the O/I/F map. Heuristic placed it on " +
    section +
    " for now — add the GL account or its group to CODER1_CASH_FLOW_ACTIVITY_MAP (or pass groupMap) so this list clears."
  );
}

function round2(n: number) {
  return Math.round((n || 0) * 100) / 100;
}

function compact(n: number) {
  return formatMoneyCompact(n, "$0");
}

/**
 * Cash rollforward: Beginning + classified period activity (O+I+F) = Ending.
 * Same 0.1% Inform tolerance as P&L / Balance Sheet RECONCILED badges.
 * Residual / plug is not activity — leftover means REVIEW REQUIRED.
 */
export function cashFlowCashRecon(
  beginCash: number,
  operating: number,
  investing: number,
  financing: number,
  endCash: number
): {
  periodActivity: number;
  impliedEndCash: number;
  tieDiff: number;
  ties: boolean;
  recon: CfCashRecon;
} {
  const begin = round2(beginCash);
  const periodActivity = round2((operating || 0) + (investing || 0) + (financing || 0));
  const end = round2(endCash);
  const impliedEndCash = round2(begin + periodActivity);
  const books = glBooksVariance(impliedEndCash, end);
  const status = classifyGlBooksVariance(books);
  const tieDiff = round2(end - impliedEndCash);
  const ties = status === "reconciled";
  return {
    periodActivity: periodActivity,
    impliedEndCash: impliedEndCash,
    tieDiff: tieDiff,
    ties: ties,
    recon: {
      status: status,
      label: glBooksStatusLabel(status),
      note: ties
        ? "Beginning cash + period activity (operations, investing, financing) equals ending cash within 0.1%."
        : "Beginning cash + period activity does not equal ending cash within the 0.1% Inform tolerance.",
    },
  };
}

const KNOWN_PL_CODES: Record<string, true> = {
  PSI: true,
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
  REV: true,
  OPE: true,
  GAE: true,
  VEHEXP: true,
  LABEXP: true,
  OE: true,
  TAX: true,
  FREIGHT: true,
  MARKET: true,
};

function isDepreciation(code: string) {
  const c = normalizeGroupCode(code);
  if (c.indexOf("BANKCC") >= 0) return false;
  if (isPrepaid(c)) return false;
  if (c.indexOf("DEPR") >= 0 || c.indexOf("AMORT") >= 0) return true;
  if (c.indexOf("ACCUM DEP") >= 0 || c.indexOf("ACCUMDEP") >= 0) return true;
  if (c === "DEP" || c === "DEPEXP" || c === "DEP EXP" || c === "I DEPR" || c === "I AMORT") return true;
  return false;
}

export function isPrepaid(code: string) {
  const c = normalizeGroupCode(code);
  if (c === "B PPD EXP" || c === "PPD EXP" || c === "PPDEXP" || c === "B PPDEXP") return true;
  if (c.indexOf("PREPAID") >= 0 || c.indexOf("PREPAY") >= 0) return true;
  if (/\bPPD\b/.test(c) || c.indexOf("PPD EXP") >= 0) return true;
  return false;
}

export function isIncomeSummary(code: string) {
  const c = normalizeGroupCode(code);
  return c === "IS" || c === "B IS" || c === "INCSUM" || c === "INC SUM" || c === "INCOME SUMMARY";
}

function isKnownPlCode(code: string) {
  return !!KNOWN_PL_CODES[normalizeGroupCode(code)];
}

function isBsKind(kind: string) {
  return (
    kind === "cash" ||
    kind === "ar" ||
    kind === "inv" ||
    kind === "oca" ||
    kind === "ap" ||
    kind === "ccp" ||
    kind === "custdep" ||
    kind === "prliab" ||
    kind === "rentpay" ||
    kind === "accrexp" ||
    kind === "ppe" ||
    kind === "othast" ||
    kind === "mkt" ||
    kind === "np" ||
    kind === "distrib" ||
    kind === "owndrw" ||
    kind === "opbaleq" ||
    kind === "re"
  );
}

/**
 * Inform CPG/BF park cash GLs on CURASTS (current-asset catch-all), not B CASH.
 * Sweep / market-smart / petty / bank / savings descriptions are cash.
 * Do not treat discounts, bank charges, cash over/short, AR, or inventory as cash.
 */
export function looksLikeInformCashAccount(
  groupCode: string,
  glDesc?: string | null,
  glNum?: string | null
): boolean {
  const kind = classifyGroup(groupCode);
  const c = normalizeGroupCode(groupCode);
  const assetCatchAll = kind === "cash" || kind === "curasts" || kind === "oca" || c === "CURASTS";
  if (!assetCatchAll) return false;
  void glNum;
  const desc = String(glDesc || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  if (!desc) return false;
  if (
    /discount|over\s*\/\s*short|over\/short|bank charge|n\/p|note payable|receivable|inventory|freight/.test(
      desc
    )
  ) {
    return false;
  }
  return (
    /\bpetty cash\b/.test(desc) ||
    /\bcash in bank\b/.test(desc) ||
    /\bcash\b/.test(desc) ||
    /\bsweep\b/.test(desc) ||
    /\bsavings\b/.test(desc) ||
    /\bchecking\b/.test(desc) ||
    /undeposit/.test(desc) ||
    /\bmoney market\b/.test(desc) ||
    /\bmarket smart\b/.test(desc)
  );
}

function normalizeInformDesc(glDesc?: string | null) {
  return String(glDesc || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Inform parks dep/amort expense on GAE/OE and accum contra on FIXASTS/OTHASTS.
 * Group map then hides the add-back and dumps the write-down into investing.
 */
export function looksLikeInformDepreciation(glDesc?: string | null): boolean {
  const desc = normalizeInformDesc(glDesc);
  if (!desc) return false;
  if (/income|discount/.test(desc)) return false;
  return (
    /accumulat(?:ed)?\s+(?:deprec|amort)/.test(desc) ||
    /\bless accumulat/.test(desc) ||
    /\bdepreciation expense\b/.test(desc) ||
    /\bamortization expense\b/.test(desc)
  );
}

/**
 * Inform parks cash dividends on SE (same group as RE). Skipping the whole
 * group hides the YTD payout — CPG 35800000 is $200,000 in FY26 P9 and P12.
 */
export function looksLikeInformDividendOrDraw(glDesc?: string | null): boolean {
  const desc = normalizeInformDesc(glDesc);
  if (!desc) return false;
  if (/income|rev/.test(desc)) return false;
  return /\bdividends?\b/.test(desc) || /\bdistributions?\b/.test(desc) || /\bowner draws?\b/.test(desc);
}

export function cashFlowRole(
  groupCode: string,
  statement: string,
  groupMap?: CashFlowGroupMap | null,
  glNum?: string | null,
  glDesc?: string | null
): CfRole {
  const mapped = lookupCashFlowGroupMap(groupCode, groupMap, glNum);
  // CURASTS is mapped to operating (op_asset). Cash GLs on that catch-all
  // still have to be cash, or begin/end cash stay $0.
  if (
    looksLikeInformCashAccount(groupCode, glDesc, glNum) &&
    (!mapped || mapped === "op_asset" || mapped === "other")
  ) {
    return "cash";
  }
  if (
    looksLikeInformDepreciation(glDesc) &&
    (!mapped || mapped === "income" || mapped === "invest" || mapped === "op_asset" || mapped === "other")
  ) {
    return "depreciation";
  }
  if (
    looksLikeInformDividendOrDraw(glDesc) &&
    (!mapped || mapped === "equity_skip" || mapped === "finance" || mapped === "other")
  ) {
    return "finance";
  }
  if (mapped) return mapped;

  const kind = classifyGroup(groupCode);
  const c = normalizeGroupCode(groupCode);

  // Closing / income-summary must never become NI or an Other dump.
  if (isIncomeSummary(c) || kind === "re") return "equity_skip";

  if (kind === "cash") return "cash";
  if (c.indexOf("UNDEP") >= 0) return "cash";
  if (c === "CASH" || c.indexOf("B CASH") === 0) return "cash";
  if (c.indexOf("BANK") >= 0 && c.indexOf("FEE") < 0 && c.indexOf("CC") < 0) return "cash";

  if (isDepreciation(c)) return "depreciation";
  if (isPrepaid(c) || kind === "ar" || kind === "inv" || kind === "oca" || kind === "curasts") return "op_asset";
  if (
    kind === "ap" ||
    kind === "ccp" ||
    kind === "custdep" ||
    kind === "prliab" ||
    kind === "rentpay" ||
    kind === "accrexp" ||
    kind === "curlia"
  ) {
    return "op_liab";
  }
  if (kind === "ppe" || kind === "othast" || kind === "mkt") return "invest";
  if (kind === "np" || kind === "distrib" || kind === "owndrw" || kind === "opbaleq" || kind === "ltlia") return "finance";

  if (c === "B ADDPIC" || c === "ADDPIC") return "finance";
  if (c === "B STDEBT" || c === "STDEBT") return "finance";
  if (c === "B TAXPAY" || c === "TAXPAY") return "op_liab";
  if (c === "B OTHCURLI" || c === "OTHCURLI" || c === "OTHCURLIA") return "op_liab";

  // Known P&L groups tagged Other/BS still feed net income — not residual.
  if (isKnownPlCode(c) && !isBsKind(kind) && c.indexOf("B ") !== 0) {
    return "income";
  }

  // True income-statement activity. Do not swallow B-prefixed or known BS groups
  // when the reports field is mis-tagged IS (the IS trust gap).
  if (statement === "IS" && c.indexOf("B ") !== 0 && !isBsKind(kind)) {
    return "income";
  }

  if (c.indexOf("B ") === 0 || statement === "BS" || isBsKind(kind)) {
    if (c.indexOf("CASH") >= 0) return "cash";
    if (c.indexOf("RECEIV") >= 0 || /\bAR\b/.test(c)) return "op_asset";
    if (c.indexOf("INV") >= 0 && c.indexOf("INVEST") < 0) return "op_asset";
    if (c.indexOf("PREPAID") >= 0 || isPrepaid(c)) return "op_asset";
    if (c.indexOf("PAYABLE") >= 0 || c.indexOf("ACCR") >= 0) return "op_liab";
    if (c.indexOf("PPE") >= 0 || c.indexOf("FIXED") >= 0 || c.indexOf("EQUIP") >= 0 || c.indexOf("VEHICLE") >= 0) {
      return "invest";
    }
    if (c.indexOf("INVEST") >= 0 || c.indexOf("SECUR") >= 0) return "invest";
    if (c.indexOf("NOTE") >= 0 || c.indexOf("LOAN") >= 0 || c.indexOf("DEBT") >= 0 || c.indexOf("MORT") >= 0) {
      return "finance";
    }
    if (c.indexOf("DIST") >= 0 || c.indexOf("DRAW") >= 0 || c.indexOf("DIVID") >= 0) return "finance";
    if (c.indexOf("EQUITY") >= 0 || c.indexOf("CAPITAL") >= 0 || c.indexOf("PIC") >= 0) return "finance";
    if (c.indexOf("RETAIN") >= 0) return "equity_skip";
    if (c.indexOf("PAY") >= 0 || c.indexOf("LIAB") >= 0) return "op_liab";
    if (/\bDEP\b/.test(c) && c.indexOf("UNDEP") < 0 && !isPrepaid(c) && !isDepreciation(c)) return "op_liab";
    return "other";
  }
  return "other";
}

function lineMeta(role: CfRole, kind: string, code: string, glDesc?: string | null): {
  id: string;
  section: CfSection["id"];
  label: string;
  hint: string;
  kind: CfLineKind;
} {
  if (role === "income") {
    return {
      id: "ni",
      section: "operating",
      label: "Net income",
      hint: "P&L for this span (credits in, expenses out). Starting point of the indirect method.",
      kind: "income",
    };
  }
  if (role === "depreciation") {
    return {
      id: "dep",
      section: "operating",
      label: "Depreciation & amortization add-back",
      hint: "Non-cash — expense reduced net income but no cash left the bank. Added back to operations.",
      kind: "noncash",
    };
  }
  if (role === "op_asset") {
    if (isPrepaid(code)) {
      return {
        id: "ppd",
        section: "operating",
        label: "Prepaid expenses",
        hint: "Cash paid ahead of the expense (B PPD EXP). Increase uses cash; decrease is the prepaid burning through NI.",
        kind: "working_capital",
      };
    }
    if (kind === "ar") {
      return { id: "ar", section: "operating", label: "Accounts receivable", hint: "Increase in AR uses cash", kind: "working_capital" };
    }
    if (kind === "inv") {
      return { id: "inv", section: "operating", label: "Inventory", hint: "Increase in stock uses cash", kind: "working_capital" };
    }
    if (kind === "oca") {
      return {
        id: "oca",
        section: "operating",
        label: "Other current assets",
        hint: "Working-capital assets other than AR, inventory, and prepaids",
        kind: "working_capital",
      };
    }
    return { id: "op_asset_other", section: "operating", label: "Other operating assets", hint: "Working-capital assets", kind: "working_capital" };
  }
  if (role === "op_liab") {
    if (kind === "ap") {
      return { id: "ap", section: "operating", label: "Accounts payable", hint: "Increase in AP provides cash", kind: "working_capital" };
    }
    if (kind === "ccp") {
      return { id: "ccp", section: "operating", label: "Credit cards", hint: "Card balances owed", kind: "working_capital" };
    }
    if (kind === "custdep") {
      return { id: "custdep", section: "operating", label: "Customer deposits", hint: "Cash in before the job ships", kind: "working_capital" };
    }
    if (kind === "prliab") {
      return {
        id: "prliab",
        section: "operating",
        label: "Payroll liabilities",
        hint: "Payroll withheld / accrued — non-cash until remitted",
        kind: "working_capital",
      };
    }
    if (kind === "rentpay") {
      return { id: "rentpay", section: "operating", label: "Rent payable", hint: "Rent still on the books", kind: "working_capital" };
    }
    if (kind === "accrexp" || code.indexOf("ACCR") >= 0) {
      return {
        id: "accrexp",
        section: "operating",
        label: "Accrued expenses",
        hint: "Non-cash until paid — cost is in net income; the payable change is the cash timing.",
        kind: "working_capital",
      };
    }
    if (code.indexOf("TAX") >= 0) {
      return { id: "taxpay", section: "operating", label: "Taxes payable", hint: "Tax still owed", kind: "working_capital" };
    }
    return {
      id: "op_liab_other",
      section: "operating",
      label: "Other operating liabilities",
      hint: "Other current liabilities",
      kind: "working_capital",
    };
  }
  if (role === "invest") {
    if (kind === "ppe") {
      return {
        id: "ppe",
        section: "investing",
        label: "Property & equipment",
        hint: "Cash capex / disposals. When a P&L depreciation group exists, the book write-down is reversed here so investing is not the net PPE smear.",
        kind: "investing",
      };
    }
    if (kind === "mkt") {
      return { id: "mkt", section: "investing", label: "Investments", hint: "Marketable securities and investments", kind: "investing" };
    }
    if (kind === "othast") {
      return { id: "othast", section: "investing", label: "Other assets", hint: "Long-term / other assets", kind: "investing" };
    }
    return { id: "invest_other", section: "investing", label: "Other investing", hint: "Other asset purchases or sales", kind: "investing" };
  }
  if (role === "finance") {
    if (kind === "np") {
      return { id: "np", section: "financing", label: "Notes & debt", hint: "Borrowing provides cash; paydown uses cash", kind: "financing" };
    }
    if (kind === "distrib" || looksLikeInformDividendOrDraw(glDesc) || looksLikeInformDividendOrDraw(code)) {
      return {
        id: "distrib",
        section: "financing",
        label: "Owner distributions / dividends",
        hint: "Cash taken out of the company",
        kind: "financing",
      };
    }
    if (kind === "owndrw") {
      return { id: "owndrw", section: "financing", label: "Owner draws", hint: "Owner withdrawals", kind: "financing" };
    }
    if (kind === "opbaleq") {
      return { id: "opbaleq", section: "financing", label: "Opening / contributed equity", hint: "Capital in", kind: "financing" };
    }
    if (code.indexOf("STDEBT") >= 0 || code.indexOf("DEBT") >= 0) {
      return { id: "stdebt", section: "financing", label: "Short-term debt", hint: "Revolvers and short-term notes", kind: "financing" };
    }
    if (code.indexOf("PIC") >= 0 || code.indexOf("CAPITAL") >= 0) {
      return { id: "capital", section: "financing", label: "Capital contributions", hint: "Equity put in", kind: "financing" };
    }
    return { id: "finance_other", section: "financing", label: "Other financing", hint: "Other debt or equity", kind: "financing" };
  }
  const namedSection = namedUnmappedActivity(code);
  return {
    id: "named_" + (code || "unknown").replace(/\s+/g, "_"),
    section: namedSection,
    label: code || "Unmapped group",
    hint: "Unmapped GL group with activity — named on " + namedSection + " until the O/I/F map places it. Not a residual dump.",
    kind: namedSection === "investing" ? "investing" : namedSection === "financing" ? "financing" : "working_capital",
  };
}

function emptySnap(key: string): MonthSnap {
  return { key: key, cash: 0, groups: {}, accounts: {} };
}

function yearOfKey(key: string) {
  return key ? parseInt(key.slice(0, 4), 10) : 0;
}

function monthOfKey(key: string) {
  return key && key.length >= 7 ? parseInt(key.slice(5, 7), 10) : 0;
}

function lastKeyOnOrBefore(keys: string[], bound: string) {
  let found = "";
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] <= bound) found = keys[i];
  }
  return found;
}

function lastKeyInYear(keys: string[], year: number) {
  let found = "";
  for (let i = 0; i < keys.length; i++) {
    if (yearOfKey(keys[i]) === year) found = keys[i];
  }
  return found;
}

function sheetForRole(role: CfRole, groupCode: string, statement: string): "IS" | "BS" | "Other" {
  const c = normalizeGroupCode(groupCode);
  if (role === "income") return "IS";
  if (role === "depreciation") {
    if (statement === "BS" || c.indexOf("B ") === 0 || c.indexOf("ACCUM") >= 0) return "BS";
    return "IS";
  }
  if (role === "cash" || role === "op_asset" || role === "op_liab" || role === "invest" || role === "finance" || role === "equity_skip") {
    return "BS";
  }
  if (c.indexOf("B ") === 0) return "BS";
  return statement === "IS" || statement === "BS" ? statement : "Other";
}

function padMonth(month: number) {
  return month < 10 ? "0" + month : String(month);
}

function calendarKey(year: number, month: number) {
  return year + "-" + padMonth(month);
}

function previousCalendarKey(key: string) {
  const y = yearOfKey(key);
  const m = monthOfKey(key);
  if (!y || !m) return "";
  if (m <= 1) return calendarKey(y - 1, 12);
  return calendarKey(y, m - 1);
}

export function cashFlowQuarterStart(month: number) {
  const m = month >= 1 && month <= 12 ? month : 12;
  return Math.floor((m - 1) / 3) * 3 + 1;
}

export function cashFlowQuarterIndex(month: number) {
  return Math.floor((cashFlowQuarterStart(month) - 1) / 3) + 1;
}

export function emptyCashFlowCompMoney(): CashFlowCompMoney {
  return { month: null, quarter: null, ytd: null, priorYear: null };
}

export function cashFlowCompValue(money: CashFlowCompMoney | null | undefined, key: CashFlowCompKey): number | null {
  if (!money) return null;
  const value = money[key];
  return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
}

export function formatCashFlowCompEmpty(reason?: string | null) {
  return reason || "Not in the GL. This comparison was not invented.";
}

function buildSnaps(periods: GlPeriod[], groupMap?: CashFlowGroupMap | null) {
  const byKey: Record<string, MonthSnap> = {};
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    const key = monthKey(row.endDate);
    if (!key) continue;
    if (!byKey[key]) byKey[key] = emptySnap(key);
    const snap = byKey[key];
    const role = cashFlowRole(row.groupCode, row.statement, groupMap, row.glNum, row.glDesc);
    const side = naturalBalance(row.groupCode, row.statement);
    const sheet = sheetForRole(role, row.groupCode, row.statement);
    if (role === "cash" && sheet === "BS") snap.cash += row.endBal;
    const akey = accountKey(row.glNum, row.groupCode);
    if (!snap.accounts[akey]) {
      snap.accounts[akey] = {
        glNum: String(row.glNum || ""),
        glDesc: row.glDesc || row.glNum || row.groupCode,
        groupCode: row.groupCode,
        groupDesc: row.groupDesc || row.groupCode,
        role: role,
        mapped: isCashFlowMapped(row.groupCode, groupMap, row.glNum),
        side: side,
        statement: sheet,
        endBal: 0,
        amount: 0,
      };
    }
    const acct = snap.accounts[akey];
    if (sheet === "BS") acct.endBal += row.endBal;
    else acct.amount += row.amount;
    if (!snap.groups[row.groupCode]) {
      snap.groups[row.groupCode] = {
        code: row.groupCode,
        desc: row.groupDesc || row.groupCode,
        role: role,
        side: side,
        statement: sheet,
        endBal: 0,
        amount: 0,
      };
    }
    const g = snap.groups[row.groupCode];
    if (sheet === "BS") g.endBal += row.endBal;
    else g.amount += row.amount;
  }
  const keys = Object.keys(byKey);
  keys.sort();
  return { byKey: byKey, keys: keys };
}

function cashImpact(side: "debit" | "credit", delta: number) {
  return side === "credit" ? delta : -delta;
}

function addGroupDetail(line: CfLine, code: string, desc: string, amount: number) {
  if (!amount) return;
  let found = false;
  for (let i = 0; i < line.groups.length; i++) {
    if (line.groups[i].code === code) {
      line.groups[i].amount += amount;
      found = true;
      break;
    }
  }
  if (!found) line.groups.push({ code: code, desc: desc, amount: amount });
}

function addAccountDetail(
  line: CfLine,
  acc: { glNum: string; glDesc: string; groupCode: string; groupDesc: string },
  amount: number,
  begin: number,
  end: number
) {
  if (!amount && !begin && !end) return;
  if (!line.accounts) line.accounts = [];
  const glNum = String(acc.glNum || "").trim();
  const groupCode = acc.groupCode || "";
  for (let i = 0; i < line.accounts.length; i++) {
    if (line.accounts[i].glNum === glNum && line.accounts[i].groupCode === groupCode) {
      line.accounts[i].amount += amount;
      line.accounts[i].begin += begin;
      line.accounts[i].end += end;
      return;
    }
  }
  line.accounts.push({
    glNum: glNum,
    glDesc: acc.glDesc || glNum || groupCode,
    groupCode: groupCode,
    groupDesc: acc.groupDesc || groupCode,
    amount: amount,
    begin: begin,
    end: end,
  });
}

function finishLineAccounts(line: CfLine) {
  const rows = line.accounts || [];
  const kept: CfLineAccount[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const next = {
      glNum: row.glNum,
      glDesc: row.glDesc,
      groupCode: row.groupCode,
      groupDesc: row.groupDesc,
      amount: round2(row.amount),
      begin: round2(row.begin),
      end: round2(row.end),
    };
    if (Math.abs(next.amount) < 0.5 && Math.abs(next.begin) < 0.5 && Math.abs(next.end) < 0.5) continue;
    kept.push(next);
  }
  kept.sort(function (a, b) {
    return Math.abs(b.amount) - Math.abs(a.amount);
  });
  line.accounts = kept;
}

function statementForWindow(
  snaps: { byKey: Record<string, MonthSnap>; keys: string[] },
  year: number,
  throughKey: string,
  beginKey: string,
  niMode: "ytd" | "month" = "ytd",
  niFromKey?: string
): Omit<CashFlowStatement, "monthly" | "prior" | "story" | "source" | "use" | "comparisons"> | null {
  const endSnap = snaps.byKey[throughKey];
  if (!endSnap) return null;
  const beginSnap = beginKey ? snaps.byKey[beginKey] : emptySnap(beginKey);
  const beginCash = beginSnap ? beginSnap.cash : 0;
  const endCash = endSnap.cash;

  const lines: Record<string, CfLine & { section: CfSection["id"] }> = {};
  function ensure(meta: { id: string; section: CfSection["id"]; label: string; hint: string; kind?: CfLineKind }) {
    if (!lines[meta.id]) {
      lines[meta.id] = {
        id: meta.id,
        label: meta.label,
        hint: meta.hint,
        amount: 0,
        begin: 0,
        end: 0,
        groups: [],
        accounts: [],
        section: meta.section,
        kind: meta.kind,
      };
    }
    return lines[meta.id];
  }

  let netIncome = 0;
  let depreciation = 0;
  let depSource: "pl" | "bs" | null = null;
  const niLine = ensure(lineMeta("income", "sales", "PSI"));

  const unmappedByKey: Record<string, CfUnmappedAccount> = {};
  function rememberUnmapped(acc: AccountAcc, amount: number) {
    if (acc.mapped || Math.abs(amount) < 0.5) return;
    const key = accountKey(acc.glNum, acc.groupCode);
    if (!unmappedByKey[key]) {
      unmappedByKey[key] = {
        glNum: acc.glNum,
        glDesc: acc.glDesc,
        groupCode: acc.groupCode,
        groupDesc: acc.groupDesc,
        amount: 0,
        heuristicRole: acc.role,
        heuristicSection: acc.role === "other" ? namedUnmappedActivity(acc.groupCode) : cashFlowRoleSection(acc.role),
        note: unmappedAccountNote(acc.role),
      };
    }
    unmappedByKey[key].amount = round2(unmappedByKey[key].amount + amount);
  }

  for (let i = 0; i < snaps.keys.length; i++) {
    const key = snaps.keys[i];
    if (yearOfKey(key) !== year) continue;
    if (key > throughKey) continue;
    if (niFromKey && key <= niFromKey) continue;
    if (niMode === "month" && key !== throughKey) continue;
    const snap = snaps.byKey[key];
    const acctKeys = Object.keys(snap.accounts);
    for (let g = 0; g < acctKeys.length; g++) {
      const acc = snap.accounts[acctKeys[g]];
      if (acc.statement === "BS") continue;
      if (isPlExcludeNiGroup(acc.groupCode)) continue;
      const contrib = acc.side === "credit" ? acc.amount : -acc.amount;
      rememberUnmapped(acc, contrib);
      if (acc.role === "income" || acc.role === "depreciation") netIncome += contrib;
      if (acc.role === "income") {
        addAccountDetail(niLine, acc, contrib, 0, contrib);
      }
      if (acc.role === "depreciation") {
        const addBack = acc.side === "credit" ? -acc.amount : acc.amount;
        depreciation += addBack;
        depSource = "pl";
        const line = ensure(lineMeta("depreciation", classifyGroup(acc.groupCode), acc.groupCode));
        line.amount += addBack;
        addGroupDetail(line, acc.groupCode, acc.groupDesc, addBack);
        addAccountDetail(line, acc, addBack, 0, addBack);
      }
    }
  }

  niLine.amount += netIncome;
  niLine.end = netIncome;

  const allKeys: string[] = [];
  const beginAccounts = beginSnap ? beginSnap.accounts : {};
  const endAccounts = endSnap.accounts;
  const beginKeys = Object.keys(beginAccounts);
  const endKeys = Object.keys(endAccounts);
  for (let i = 0; i < beginKeys.length; i++) if (allKeys.indexOf(beginKeys[i]) < 0) allKeys.push(beginKeys[i]);
  for (let i = 0; i < endKeys.length; i++) if (allKeys.indexOf(endKeys[i]) < 0) allKeys.push(endKeys[i]);

  const skippedClosing: CfTrust["skippedClosing"] = [];
  const unmappedGroups: CfTrust["unmappedGroups"] = [];
  let classifiedGroupCount = 0;
  let skippedBsDep = false;

  for (let i = 0; i < allKeys.length; i++) {
    const key = allKeys[i];
    const endA = endAccounts[key];
    const beginA = beginAccounts[key];
    const sample = endA || beginA;
    if (!sample || sample.statement === "IS") continue;
    const ytdEquityContra = looksLikeInformDividendOrDraw(sample.glDesc);
    const beginBal = ytdEquityContra ? 0 : beginA ? beginA.endBal : 0;
    const endBal = endA ? endA.endBal : 0;
    const delta = endBal - beginBal;
    // Inform stores dividend declarations as a debit on credit-normal SE.
    // presentAmount flips that to a negative presented balance; forcing debit
    // side then flipped it again into a fake inflow on contributed equity.
    const impact = ytdEquityContra ? -Math.abs(endBal) : cashImpact(sample.side, delta);
    if (!impact && !beginBal && !endBal) continue;
    rememberUnmapped(sample, impact);

    if (sample.role === "cash" || sample.role === "income") continue;

    if (sample.role === "equity_skip") {
      if (Math.abs(impact) >= 0.5) {
        skippedClosing.push({ code: sample.groupCode, desc: sample.groupDesc, amount: round2(impact) });
      }
      continue;
    }

    if (sample.role === "depreciation") {
      if (depSource === "pl") {
        skippedBsDep = true;
        continue;
      }
      depreciation += impact;
      depSource = "bs";
      const line = ensure(lineMeta("depreciation", classifyGroup(sample.groupCode), sample.groupCode));
      line.amount += impact;
      line.begin += beginBal;
      line.end += endBal;
      addGroupDetail(line, sample.groupCode, sample.groupDesc, impact);
      addAccountDetail(line, sample, impact, beginBal, endBal);
      classifiedGroupCount += 1;
      continue;
    }

    const meta = lineMeta(sample.role, classifyGroup(sample.groupCode), sample.groupCode, sample.glDesc);
    const line = ensure(meta);
    line.amount += impact;
    line.begin += beginBal;
    line.end += endBal;
    addGroupDetail(line, sample.groupCode, sample.groupDesc, impact);
    addAccountDetail(line, sample, impact, beginBal, endBal);
    if (sample.role === "other") {
      let found = false;
      for (let u = 0; u < unmappedGroups.length; u++) {
        if (unmappedGroups[u].code === sample.groupCode) {
          unmappedGroups[u].amount = round2(unmappedGroups[u].amount + impact);
          found = true;
          break;
        }
      }
      if (!found) unmappedGroups.push({ code: sample.groupCode, desc: sample.groupDesc, amount: round2(impact) });
    } else {
      classifiedGroupCount += 1;
    }
  }

  if (depSource === "pl" && lines.ppe && !skippedBsDep && Math.abs(depreciation) >= 0.5) {
    lines.ppe.amount -= depreciation;
    addGroupDetail(lines.ppe, "_noncash_dep", "Depreciation reversed from net PPE", -depreciation);
  }

  const sectionMap: Record<CfSection["id"], CfSection> = {
    operating: { id: "operating", title: "Cash from operations", total: 0, lines: [] },
    investing: { id: "investing", title: "Cash from investing", total: 0, lines: [] },
    financing: { id: "financing", title: "Cash from financing", total: 0, lines: [] },
    other: { id: "other", title: "Unexplained residual", total: 0, lines: [] },
  };

  const ids = Object.keys(lines);
  for (let i = 0; i < ids.length; i++) {
    const line = lines[ids[i]];
    line.amount = round2(line.amount);
    line.begin = round2(line.begin);
    line.end = round2(line.end);
    finishLineAccounts(line);
    const keepCore = line.id === "ni" || line.id === "ar" || line.id === "inv" || line.id === "ap" || line.id === "dep" || line.id === "ppd";
    if (!keepCore && Math.abs(line.amount) < 0.5) continue;
    sectionMap[line.section].lines.push(line);
    sectionMap[line.section].total += line.amount;
  }

  const order = [
    "ni",
    "dep",
    "ar",
    "inv",
    "ppd",
    "oca",
    "op_asset_other",
    "ap",
    "ccp",
    "custdep",
    "prliab",
    "rentpay",
    "accrexp",
    "taxpay",
    "op_liab_other",
  ];
  function sortLines(list: CfLine[]) {
    list.sort((a, b) => {
      const ia = order.indexOf(a.id);
      const ib = order.indexOf(b.id);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      return Math.abs(b.amount) - Math.abs(a.amount);
    });
  }
  sortLines(sectionMap.operating.lines);
  sortLines(sectionMap.investing.lines);
  sortLines(sectionMap.financing.lines);
  sortLines(sectionMap.other.lines);

  let operating = round2(sectionMap.operating.total);
  let investing = round2(sectionMap.investing.total);
  const financing = round2(sectionMap.financing.total);
  let other = round2(sectionMap.other.total);
  sectionMap.operating.total = operating;
  sectionMap.investing.total = investing;
  sectionMap.financing.total = financing;
  sectionMap.other.total = other;

  const netChange = round2(endCash - beginCash);
  const explained = round2(operating + investing + financing + other);
  const tieDiff = round2(netChange - explained);
  const unmappedAccounts = Object.keys(unmappedByKey)
    .map(function (key) {
      return unmappedByKey[key];
    })
    .sort(function (a, b) {
      return Math.abs(b.amount) - Math.abs(a.amount);
    });

  const residualBits: string[] = [];
  if (unmappedAccounts.length) {
    residualBits.push(
      "Unmapped GL accounts with activity: " +
        unmappedAccounts
          .map(function (row) {
            return row.glNum ? row.glNum + " (" + row.groupCode + ")" : row.groupCode;
          })
          .join(", ")
    );
  }
  if (unmappedGroups.length) {
    residualBits.push(
      "Unmapped groups " +
        unmappedGroups
          .map(function (g) {
            return g.code;
          })
          .join(", ")
    );
  }
  if (skippedClosing.length) {
    residualBits.push(
      "Closing accounts skipped (already in net income): " +
        skippedClosing
          .map(function (g) {
            return g.code;
          })
          .join(", ")
    );
  }
  if (Math.abs(tieDiff) >= 0.5) {
    const hint =
      (residualBits.length ? residualBits.join(". ") + ". " : "") +
      "Cash changed by " +
      compact(tieDiff) +
      " more than operating + investing + financing. Not invented — leftover after classification. Coder 1 O/I/F map can name leftover groups.";
    const plug = ensure({
      id: "plug",
      section: "other",
      label: "Unexplained residual",
      hint: hint,
      kind: "residual",
    });
    plug.amount = round2((plug.amount || 0) + tieDiff);
    plug.kind = "residual";
    if (sectionMap.other.lines.filter((l) => l.id === "plug").length === 0) {
      sectionMap.other.lines.push(plug);
    }
    sectionMap.other.total = round2(sectionMap.other.total + tieDiff);
    other = sectionMap.other.total;
  }

  const otherTotal = sectionMap.other.total;
  const sections: CfSection[] = [sectionMap.operating, sectionMap.investing, sectionMap.financing];
  if (Math.abs(otherTotal) >= 0.5 || sectionMap.other.lines.length) sections.push(sectionMap.other);

  const waterfall = buildWaterfall(beginCash, operating, investing, financing, otherTotal, endCash);
  const nonCash: CfNonCashItem[] = [];
  if (Math.abs(depreciation) >= 0.5) {
    nonCash.push({
      id: "dep",
      label: "Depreciation & amortization",
      amount: round2(depreciation),
      hint:
        depSource === "bs"
          ? "From the accumulated-depreciation balance change. No P&L dep group this span."
          : "Added back to operations. When PPE is net, the same amount is reversed out of investing so capex is cash, not the book write-down.",
    });
  }

  const residualNote =
    Math.abs(otherTotal) < 0.5 && Math.abs(tieDiff) < 0.5 && !unmappedAccounts.length
      ? "Every cash movement landed on operating, investing, or financing. Every active GL account is on the O/I/F map."
      : residualBits.length
        ? residualBits.join(". ") +
          (unmappedAccounts.length
            ? ". Heuristics may have placed them on a section — they still need an explicit map entry."
            : ".")
        : "Leftover versus the change in cash after O/I/F. Not an invented reconciling bucket.";

  const roll = cashFlowCashRecon(beginCash, operating, investing, financing, endCash);
  const recon: CfCashRecon = {
    status: roll.recon.status,
    label: roll.recon.label,
    note:
      !roll.ties && Math.abs(otherTotal) >= 0.5
        ? "Unexplained residual of " +
          compact(otherTotal) +
          " sits between classified period activity and the change in cash. " +
          roll.recon.note
        : roll.recon.note,
  };

  return {
    year: year,
    priorYear: year - 1,
    asOf: throughKey,
    asOfLabel: monthLabel(throughKey + "-01"),
    beginKey: beginKey,
    beginLabel: beginKey ? monthLabel(beginKey + "-01") : "Start",
    beginCash: round2(beginCash),
    endCash: round2(endCash),
    periodActivity: roll.periodActivity,
    impliedEndCash: roll.impliedEndCash,
    netChange: netChange,
    operating: operating,
    investing: investing,
    financing: financing,
    other: otherTotal,
    netIncome: round2(netIncome),
    depreciation: round2(depreciation),
    ties: roll.ties,
    tieDiff: roll.tieDiff,
    recon: recon,
    nonCash: nonCash,
    trust: {
      residual: otherTotal,
      residualNote: residualNote,
      unmappedGroups: unmappedGroups,
      unmappedAccounts: unmappedAccounts,
      classifiedGroupCount: classifiedGroupCount,
      skippedClosing: skippedClosing,
    },
    sections: sections,
    waterfall: waterfall,
  };
}

function buildWaterfall(
  begin: number,
  ops: number,
  inv: number,
  fin: number,
  other: number,
  end: number
): CfWaterfallRow[] {
  const rows: CfWaterfallRow[] = [];
  let cursor = begin;
  rows.push({ name: "Beginning cash", kind: "total", section: "cash", start: 0, end: begin, value: begin });
  function change(name: string, value: number, section: string) {
    if (section === "other" && Math.abs(value) < 0.5) return;
    const next = cursor + value;
    rows.push({
      name: name,
      kind: "change",
      section: section,
      start: cursor,
      end: next,
      value: value,
    });
    cursor = next;
  }
  change("Operations", ops, "operating");
  change("Investing", inv, "investing");
  change("Financing", fin, "financing");
  change("Residual", other, "other");
  rows.push({ name: "Ending cash", kind: "total", section: "cash", start: 0, end: end, value: end });
  return rows;
}

function verb(n: number) {
  return n >= 0 ? "brought in" : "used";
}

function makeStory(s: {
  beginCash: number;
  endCash: number;
  operating: number;
  investing: number;
  financing: number;
}) {
  const direction = s.endCash >= s.beginCash ? "rose" : "fell";
  return (
    "Cash " +
    direction +
    " from " +
    compact(s.beginCash) +
    " to " +
    compact(s.endCash) +
    ". Operations " +
    verb(s.operating) +
    " " +
    compact(Math.abs(s.operating)) +
    ", investing " +
    verb(s.investing) +
    " " +
    compact(Math.abs(s.investing)) +
    ", and financing " +
    verb(s.financing) +
    " " +
    compact(Math.abs(s.financing)) +
    "."
  );
}

function pickDrivers(sections: CfSection[]) {
  let source: { label: string; amount: number } | null = null;
  let use: { label: string; amount: number } | null = null;
  for (let s = 0; s < sections.length; s++) {
    const lines = sections[s].lines;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.id === "plug" || line.kind === "residual") continue;
      if (line.amount > 0 && (!source || line.amount > source.amount)) {
        source = { label: line.label, amount: line.amount };
      }
      if (line.amount < 0 && (!use || line.amount < use.amount)) {
        use = { label: line.label, amount: line.amount };
      }
    }
  }
  return { source: source, use: use };
}

function monthlySeries(
  snaps: { byKey: Record<string, MonthSnap>; keys: string[] },
  throughKey: string
): CfMonthRow[] {
  const out: CfMonthRow[] = [];
  for (let i = 0; i < snaps.keys.length; i++) {
    const key = snaps.keys[i];
    if (key > throughKey) continue;
    const prevKey = i > 0 ? snaps.keys[i - 1] : "";
    if (!prevKey) continue;
    const y = yearOfKey(key);
    const built = statementForWindow(snaps, y, key, prevKey, "month");
    if (!built) continue;
    out.push({
      key: key,
      month: monthLabel(key + "-01"),
      operating: built.operating,
      investing: built.investing,
      financing: built.financing,
      other: built.other,
      net: built.netChange,
      endCash: built.endCash,
    });
  }
  if (out.length > 18) return out.slice(out.length - 18);
  return out;
}

export type BuildCashFlowOptions = {
  /** Coder 1 O/I/F map. Merged on top of CODER1_CASH_FLOW_ACTIVITY_MAP. */
  groupMap?: CashFlowGroupMap | null;
};

type CfWindowStmt = NonNullable<ReturnType<typeof statementForWindow>>;

function amountForCompLine(stmt: CfWindowStmt | null, id: string, sectionId: string): number | null {
  if (!stmt) return null;
  if (id === "begin-cash") return stmt.beginCash;
  if (id === "end-cash") return stmt.endCash;
  if (id === "net-change") return stmt.netChange;
  if (id === "operating-total" || (id === "operating" && sectionId === "operating")) return stmt.operating;
  if (id === "investing-total" || (id === "investing" && sectionId === "investing")) return stmt.investing;
  if (id === "financing-total" || (id === "financing" && sectionId === "financing")) return stmt.financing;
  if (id === "other-total" || (id === "other" && sectionId === "other")) return stmt.other;
  const sections = stmt.sections || [];
  for (let s = 0; s < sections.length; s++) {
    if (id === sections[s].id + "-total") return sections[s].total;
    const lines = sections[s].lines || [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].id === id) return lines[i].amount;
    }
  }
  return null;
}

function missingWindow(key: CashFlowCompKey, label: string, reason: string): CashFlowCompWindow {
  return {
    key: key,
    label: label,
    asOf: null,
    beginLabel: null,
    present: false,
    emptyReason: reason,
  };
}

function presentWindow(key: CashFlowCompKey, label: string, stmt: CfWindowStmt): CashFlowCompWindow {
  return {
    key: key,
    label: label,
    asOf: stmt.asOf,
    beginLabel: stmt.beginLabel || null,
    present: true,
    emptyReason: null,
  };
}

function windowForMonth(
  snaps: { byKey: Record<string, MonthSnap>; keys: string[] },
  throughKey: string
): { stmt: CfWindowStmt | null; meta: CashFlowCompWindow } {
  const year = yearOfKey(throughKey);
  const month = monthOfKey(throughKey);
  const label = monthLabel(throughKey + "-01") || "Month";
  if (!year || !month || !snaps.byKey[throughKey]) {
    return {
      stmt: null,
      meta: missingWindow("month", label, "Current month is not in the GL. Month amounts were not invented."),
    };
  }
  const prevBound = previousCalendarKey(throughKey);
  const beginKey = prevBound ? lastKeyOnOrBefore(snaps.keys, prevBound) : "";
  const stmt = statementForWindow(snaps, year, throughKey, beginKey === throughKey ? "" : beginKey, "month");
  if (!stmt) {
    return {
      stmt: null,
      meta: missingWindow("month", label, "Current month is not in the GL. Month amounts were not invented."),
    };
  }
  return { stmt: stmt, meta: presentWindow("month", label, stmt) };
}

function windowForQuarter(
  snaps: { byKey: Record<string, MonthSnap>; keys: string[] },
  throughKey: string
): { stmt: CfWindowStmt | null; meta: CashFlowCompWindow } {
  const year = yearOfKey(throughKey);
  const month = monthOfKey(throughKey);
  const q = cashFlowQuarterIndex(month);
  const label = year ? "Q" + q + " " + year : "Quarter";
  if (!year || !month || !snaps.byKey[throughKey]) {
    return {
      stmt: null,
      meta: missingWindow("quarter", label, "Current quarter is not in the GL. Quarter amounts were not invented."),
    };
  }
  const qStart = cashFlowQuarterStart(month);
  const qStartKey = calendarKey(year, qStart);
  const beforeQuarter = previousCalendarKey(qStartKey);
  const beginKey = beforeQuarter ? lastKeyOnOrBefore(snaps.keys, beforeQuarter) : "";
  const niFromKey = qStart > 1 ? beforeQuarter : "";
  const stmt = statementForWindow(
    snaps,
    year,
    throughKey,
    beginKey === throughKey ? "" : beginKey,
    "ytd",
    niFromKey && niFromKey < throughKey ? niFromKey : undefined
  );
  if (!stmt) {
    return {
      stmt: null,
      meta: missingWindow("quarter", label, "Current quarter is not in the GL. Quarter amounts were not invented."),
    };
  }
  return { stmt: stmt, meta: presentWindow("quarter", label, stmt) };
}

function windowForYtd(
  snaps: { byKey: Record<string, MonthSnap>; keys: string[] },
  current: CfWindowStmt
): { stmt: CfWindowStmt; meta: CashFlowCompWindow } {
  return {
    stmt: current,
    meta: presentWindow("ytd", "YTD " + current.year, current),
  };
}

function windowForPriorYear(
  snaps: { byKey: Record<string, MonthSnap>; keys: string[] },
  current: CfWindowStmt
): { stmt: CfWindowStmt | null; meta: CashFlowCompWindow } {
  const priorYear = current.year - 1;
  const throughMonth = monthOfKey(current.asOf);
  const label = "YTD " + priorYear;
  const priorBound = calendarKey(priorYear, throughMonth || 12);
  const priorThrough = lastKeyOnOrBefore(snaps.keys, priorBound);
  if (!priorThrough || yearOfKey(priorThrough) !== priorYear) {
    return {
      stmt: null,
      meta: missingWindow("priorYear", label, "Prior-year cash flow is not in the GL. PY amounts were not invented."),
    };
  }
  const priorBegin = lastKeyInYear(snaps.keys, priorYear - 1);
  const stmt = statementForWindow(snaps, priorYear, priorThrough, priorBegin);
  if (!stmt) {
    return {
      stmt: null,
      meta: missingWindow("priorYear", label, "Prior-year cash flow is not in the GL. PY amounts were not invented."),
    };
  }
  return { stmt: stmt, meta: presentWindow("priorYear", label, stmt) };
}

function pushCompLine(
  lines: CashFlowCompLine[],
  id: string,
  label: string,
  kind: CashFlowCompLine["kind"],
  sectionId: string,
  indent: number,
  windows: { month: CfWindowStmt | null; quarter: CfWindowStmt | null; ytd: CfWindowStmt | null; priorYear: CfWindowStmt | null }
) {
  if (kind === "header") {
    lines.push({
      id: id,
      label: label,
      kind: kind,
      sectionId: sectionId,
      indent: indent,
      money: emptyCashFlowCompMoney(),
    });
    return;
  }
  lines.push({
    id: id,
    label: label,
    kind: kind,
    sectionId: sectionId,
    indent: indent,
    money: {
      month: amountForCompLine(windows.month, id, sectionId),
      quarter: amountForCompLine(windows.quarter, id, sectionId),
      ytd: amountForCompLine(windows.ytd, id, sectionId),
      priorYear: amountForCompLine(windows.priorYear, id, sectionId),
    },
  });
}

function buildCashFlowComparisons(
  snaps: { byKey: Record<string, MonthSnap>; keys: string[] },
  current: CfWindowStmt
): CashFlowComparisons {
  const month = windowForMonth(snaps, current.asOf);
  const quarter = windowForQuarter(snaps, current.asOf);
  const ytd = windowForYtd(snaps, current);
  const priorYear = windowForPriorYear(snaps, current);
  const windows = {
    month: month.stmt,
    quarter: quarter.stmt,
    ytd: ytd.stmt,
    priorYear: priorYear.stmt,
  };
  const lines: CashFlowCompLine[] = [];
  pushCompLine(lines, "begin-cash", "Beginning cash", "line", "cash", 0, windows);
  const sections = current.sections || [];
  const seen: Record<string, boolean> = {};
  for (let s = 0; s < sections.length; s++) {
    const section = sections[s];
    pushCompLine(lines, section.id + "-h", section.title, "header", section.id, 0, windows);
    const rows = section.lines || [];
    for (let i = 0; i < rows.length; i++) {
      seen[rows[i].id] = true;
      pushCompLine(lines, rows[i].id, rows[i].label, "line", section.id, 1, windows);
    }
    pushCompLine(lines, section.id + "-total", "Total " + section.title.toLowerCase(), "subtotal", section.id, 0, windows);
  }
  const extraWindows = [month.stmt, quarter.stmt, priorYear.stmt];
  for (let w = 0; w < extraWindows.length; w++) {
    const stmt = extraWindows[w];
    if (!stmt) continue;
    const extraSections = stmt.sections || [];
    for (let s = 0; s < extraSections.length; s++) {
      const extraLines = extraSections[s].lines || [];
      for (let i = 0; i < extraLines.length; i++) {
        const line = extraLines[i];
        if (seen[line.id]) continue;
        seen[line.id] = true;
        const insertAt = lines.findIndex(function (row) {
          return row.id === extraSections[s].id + "-total";
        });
        const next: CashFlowCompLine = {
          id: line.id,
          label: line.label,
          kind: "line",
          sectionId: extraSections[s].id,
          indent: 1,
          money: {
            month: amountForCompLine(windows.month, line.id, extraSections[s].id),
            quarter: amountForCompLine(windows.quarter, line.id, extraSections[s].id),
            ytd: amountForCompLine(windows.ytd, line.id, extraSections[s].id),
            priorYear: amountForCompLine(windows.priorYear, line.id, extraSections[s].id),
          },
        };
        if (insertAt >= 0) lines.splice(insertAt, 0, next);
        else lines.push(next);
      }
    }
  }
  pushCompLine(lines, "net-change", "Net change in cash", "total", "net", 0, windows);
  pushCompLine(lines, "end-cash", "Ending cash", "total", "cash", 0, windows);

  const meta: Record<CashFlowCompKey, CashFlowCompWindow> = {
    month: month.meta,
    quarter: quarter.meta,
    ytd: ytd.meta,
    priorYear: priorYear.meta,
  };
  const legendParts: string[] = [];
  if (month.meta.present) legendParts.push("Mo = " + month.meta.label);
  if (quarter.meta.present) legendParts.push("Q = " + quarter.meta.label);
  if (ytd.meta.present) legendParts.push("YTD through " + (current.asOfLabel || current.asOf));
  if (priorYear.meta.present) legendParts.push("PY = " + priorYear.meta.label);
  const missing: string[] = [];
  const keys: CashFlowCompKey[] = ["month", "quarter", "ytd", "priorYear"];
  for (let i = 0; i < keys.length; i++) {
    if (!meta[keys[i]].present && meta[keys[i]].emptyReason) missing.push(meta[keys[i]].emptyReason as string);
  }
  return {
    columns: CASH_FLOW_COMP_COLUMNS,
    windows: meta,
    lines: lines,
    legend: legendParts.join("  ·  "),
    missingNote: missing.length ? missing.join(" ") : null,
  };
}

export function emptyCashFlowComparisons(): CashFlowComparisons {
  return {
    columns: CASH_FLOW_COMP_COLUMNS,
    windows: {
      month: missingWindow("month", "Month", formatCashFlowCompEmpty()),
      quarter: missingWindow("quarter", "Quarter", formatCashFlowCompEmpty()),
      ytd: missingWindow("ytd", "YTD", formatCashFlowCompEmpty()),
      priorYear: missingWindow("priorYear", "Prior year", formatCashFlowCompEmpty()),
    },
    lines: [],
    legend: "",
    missingNote: formatCashFlowCompEmpty(),
  };
}

export function buildCashFlowStatement(
  periods: GlPeriod[],
  year: number,
  month: number | null,
  options?: BuildCashFlowOptions
): CashFlowStatement | null {
  const snaps = buildSnaps(periods, options && options.groupMap);
  if (!snaps.keys.length) return null;

  let throughKey = lastKeyInYear(snaps.keys, year);
  if (month) {
    const bound = year + "-" + (month < 10 ? "0" + month : String(month));
    const inYear = lastKeyOnOrBefore(snaps.keys, bound);
    if (inYear && yearOfKey(inYear) === year) throughKey = inYear;
  } else {
    const asOf = latestActualsMonthKey(periods);
    const capped = asOf ? lastKeyOnOrBefore(snaps.keys, asOf) : "";
    if (capped && yearOfKey(capped) === year) throughKey = capped;
  }
  if (!throughKey) throughKey = snaps.keys[snaps.keys.length - 1];
  const resolvedYear = yearOfKey(throughKey) || year;
  const beginKey = lastKeyInYear(snaps.keys, resolvedYear - 1);

  const current = statementForWindow(snaps, resolvedYear, throughKey, beginKey);
  if (!current) return null;
  if (month == null && current.asOfLabel && !/\(to date\)/i.test(current.asOfLabel)) {
    current.asOfLabel = current.asOfLabel + " (to date)";
  }

  const throughMonth = monthOfKey(throughKey);
  const priorYear = resolvedYear - 1;
  const priorBound = priorYear + "-" + (throughMonth < 10 ? "0" + throughMonth : String(throughMonth));
  const priorThrough = lastKeyOnOrBefore(snaps.keys, priorBound);
  let prior: CashFlowStatement["prior"] = null;
  if (priorThrough && yearOfKey(priorThrough) === priorYear) {
    const priorBegin = lastKeyInYear(snaps.keys, priorYear - 1);
    const priorStmt = statementForWindow(snaps, priorYear, priorThrough, priorBegin);
    if (priorStmt) {
      prior = {
        asOf: priorStmt.asOf,
        beginCash: priorStmt.beginCash,
        endCash: priorStmt.endCash,
        netChange: priorStmt.netChange,
        operating: priorStmt.operating,
        investing: priorStmt.investing,
        financing: priorStmt.financing,
        other: priorStmt.other,
      };
    }
  }

  const drivers = pickDrivers(current.sections);
  return {
    ...current,
    year: resolvedYear,
    priorYear: priorYear,
    monthly: monthlySeries(snaps, throughKey),
    prior: prior,
    story: makeStory(current),
    source: drivers.source,
    use: drivers.use,
    comparisons: buildCashFlowComparisons(snaps, current),
  };
}
