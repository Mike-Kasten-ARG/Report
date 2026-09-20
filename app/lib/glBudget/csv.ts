import { fiscalYearNum, parseGlDate, parseGlMoney } from "../glLib";
import type {
  GlBudgetImportIssue,
  GlBudgetImportLayout,
  GlBudgetImportMapping,
  GlBudgetLineCandidate,
  GlBudgetLineMap,
  GlBudgetLineMapEntry,
  GlBudgetLineMatch,
} from "./types";

export type CsvTable = {
  headers: string[];
  rows: string[][];
};

export type ParsedImportRow = {
  rowNumber: number;
  budgetName: string;
  fiscalYear: string;
  glNum: string;
  groupCode: string;
  glDesc: string;
  period: number | null;
  amount: number | null;
  sourceKey: string;
  sourceLabel: string;
  errors: string[];
  warnings: string[];
};

export type ImportPreview = {
  rows: ParsedImportRow[];
  errorCount: number;
  warningCount: number;
  validCount: number;
  duplicateCount: number;
  unknownCount: number;
  mapping: GlBudgetImportMapping;
  layout: GlBudgetImportLayout;
  periodColumns: { header: string; period: number }[];
  headerIssues: GlBudgetImportIssue[];
  issues: GlBudgetImportIssue[];
  lineCandidates: GlBudgetLineCandidate[];
};

const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function parseCsv(text: string): CsvTable {
  const src = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src.charAt(i);
    if (inQuotes) {
      if (ch === '"') {
        if (src.charAt(i + 1) === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n") {
      row.push(cell);
      cell = "";
      if (row.length > 1 || str(row[0])) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  if (inQuotes) cell += "";
  row.push(cell);
  if (row.length > 1 || str(row[0])) rows.push(row);

  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows[0].map(function (h) {
    return str(h);
  });
  const body: string[][] = [];
  for (let r = 1; r < rows.length; r++) {
    const raw = rows[r];
    let empty = true;
    const lined: string[] = [];
    for (let c = 0; c < headers.length; c++) {
      const v = str(raw[c]);
      if (v) empty = false;
      lined.push(v);
    }
    if (!empty) body.push(lined);
  }
  return { headers: headers, rows: body };
}

function normHeader(value: string) {
  return str(value)
    .toLowerCase()
    .replace(/[%$#]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const HEADER_ALIASES: Record<keyof GlBudgetImportMapping, string[]> = {
  budgetName: ["budget_name", "budget", "name", "budgetname"],
  fiscalYear: ["fiscal_year", "fiscalyear", "year", "fy", "fyear"],
  glNum: ["gl_num", "glnum", "gl_account", "glaccount", "account", "account_number", "accountno", "item"],
  groupCode: ["group_code", "groupcode", "group", "dimension", "dept", "department"],
  field: ["field", "gl_field", "glfield", "account_or_group"],
  fieldKind: [],
  glDesc: ["gl_desc", "gldesc", "description", "desc", "account_name"],
  period: ["period", "per", "month", "ptd", "period_no", "periodno"],
  amount: ["amount", "budget_amount", "amt", "value", "dollars"],
};

export function emptyMapping(): GlBudgetImportMapping {
  return {
    budgetName: "",
    fiscalYear: "",
    glNum: "",
    groupCode: "",
    field: "",
    fieldKind: "auto",
    glDesc: "",
    period: "",
    amount: "",
  };
}

export function lineMapKey(value: string) {
  return str(value)
    .toLowerCase()
    .replace(/[%$#]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function emptyLineMap(): GlBudgetLineMap {
  return {};
}

export function readLineMap(raw: unknown): GlBudgetLineMap {
  const out: GlBudgetLineMap = {};
  if (!raw || typeof raw !== "object") return out;
  const rec = raw as Record<string, unknown>;
  const keys = Object.keys(rec);
  for (let i = 0; i < keys.length; i++) {
    const value = rec[keys[i]];
    if (!value || typeof value !== "object") continue;
    const row = value as Record<string, unknown>;
    const sourceLabel = str(row.sourceLabel || row.sourceKey || keys[i]);
    const sourceKey = lineMapKey(str(row.sourceKey) || sourceLabel || keys[i]);
    if (!sourceKey) continue;
    const matchRaw = str(row.match);
    const match: GlBudgetLineMatch =
      matchRaw === "exact" || matchRaw === "alias" || matchRaw === "manual" || matchRaw === "unmapped"
        ? matchRaw
        : str(row.glNum) || str(row.groupCode)
          ? "manual"
          : "unmapped";
    const entry: GlBudgetLineMapEntry = {
      sourceKey: sourceKey,
      sourceLabel: sourceLabel || sourceKey,
      glNum: str(row.glNum),
      groupCode: str(row.groupCode),
      glDesc: str(row.glDesc),
      match: match,
    };
    out[sourceKey] = entry;
  }
  return out;
}

export type GlAccountHint = { glNum: string; glDesc: string; groupCode: string };

export function suggestGlAccount(
  source: string,
  catalog: { accounts: GlAccountHint[]; groups: { code: string; desc: string }[] }
): { glNum: string; groupCode: string; glDesc: string; match: GlBudgetLineMatch } {
  const label = str(source);
  if (!label) return { glNum: "", groupCode: "", glDesc: "", match: "unmapped" };
  const key = lineMapKey(label);
  const accounts = catalog.accounts || [];
  for (let i = 0; i < accounts.length; i++) {
    if (lineMapKey(accounts[i].glNum) === key) {
      return {
        glNum: accounts[i].glNum,
        groupCode: accounts[i].groupCode,
        glDesc: accounts[i].glDesc,
        match: "exact",
      };
    }
  }
  for (let i = 0; i < accounts.length; i++) {
    if (lineMapKey(accounts[i].glDesc) === key && accounts[i].glDesc) {
      return {
        glNum: accounts[i].glNum,
        groupCode: accounts[i].groupCode,
        glDesc: accounts[i].glDesc,
        match: "alias",
      };
    }
  }
  const groups = catalog.groups || [];
  for (let i = 0; i < groups.length; i++) {
    if (lineMapKey(groups[i].code) === key || (groups[i].desc && lineMapKey(groups[i].desc) === key)) {
      return { glNum: "", groupCode: groups[i].code, glDesc: groups[i].desc || groups[i].code, match: "exact" };
    }
  }
  return { glNum: "", groupCode: "", glDesc: "", match: "unmapped" };
}

export function guessMapping(headers: string[]): GlBudgetImportMapping {
  const mapping = emptyMapping();
  const used: Record<string, boolean> = {};
  const keys: (keyof GlBudgetImportMapping)[] = [
    "budgetName",
    "fiscalYear",
    "glNum",
    "groupCode",
    "field",
    "glDesc",
    "period",
    "amount",
  ];
  for (let k = 0; k < keys.length; k++) {
    const key = keys[k];
    const aliases = HEADER_ALIASES[key];
    for (let h = 0; h < headers.length; h++) {
      const header = headers[h];
      const norm = normHeader(header);
      if (!norm || used[header]) continue;
      if (aliases.indexOf(norm) >= 0) {
        mapping[key] = header as never;
        used[header] = true;
        break;
      }
    }
  }
  return mapping;
}

export function parsePeriodValue(value: unknown): number | null {
  const text = str(value);
  if (!text) return null;
  if (/^[0-9]{1,2}$/.test(text)) {
    const n = parseInt(text, 10);
    return n >= 1 && n <= 12 ? n : null;
  }
  const pMatch = text.match(/^(?:p|per|period)\s*0*([1-9]|1[0-2])$/i);
  if (pMatch) return parseInt(pMatch[1], 10);
  const iso = text.match(/^([0-9]{4})[-/]([0-9]{1,2})/);
  if (iso) {
    const m = parseInt(iso[2], 10);
    return m >= 1 && m <= 12 ? m : null;
  }
  const mdy = text.match(/^([0-9]{1,2})[-/](?:[0-9]{1,2}[-/])?([0-9]{2,4})$/);
  if (mdy && text.indexOf("/") >= 0) {
    const m = parseInt(mdy[1], 10);
    if (m >= 1 && m <= 12) return m;
  }
  const named = text.match(/([A-Za-z]+)/);
  if (named) {
    const idx = MONTH_NAMES.indexOf(named[1].toLowerCase());
    if (idx >= 0) return idx + 1;
    const short = MONTH_NAMES.map(function (n) {
      return n.slice(0, 3);
    }).indexOf(named[1].toLowerCase().slice(0, 3));
    if (short >= 0) return short + 1;
  }
  const dated = parseGlDate(text);
  if (dated) {
    const m = parseInt(dated.slice(5, 7), 10);
    return m >= 1 && m <= 12 ? m : null;
  }
  return null;
}

export function parseFiscalYearValue(value: unknown): string {
  const n = fiscalYearNum(value);
  return n ? String(n) : "";
}

function col(row: string[], headers: string[], mapped: string) {
  if (!mapped) return "";
  const idx = headers.indexOf(mapped);
  if (idx < 0) return "";
  return str(row[idx]);
}

export function classifyField(
  value: string,
  catalog: { accounts: string[]; groups: string[] },
  fieldKind: "auto" | "account" | "group"
): { glNum: string; groupCode: string } {
  const v = str(value);
  if (!v) return { glNum: "", groupCode: "" };
  if (fieldKind === "account") return { glNum: v, groupCode: "" };
  if (fieldKind === "group") return { glNum: "", groupCode: v };
  const lower = v.toLowerCase();
  for (let i = 0; i < catalog.groups.length; i++) {
    if (catalog.groups[i].toLowerCase() === lower) return { glNum: "", groupCode: catalog.groups[i] };
  }
  for (let i = 0; i < catalog.accounts.length; i++) {
    if (catalog.accounts[i].toLowerCase() === lower) return { glNum: catalog.accounts[i], groupCode: "" };
  }
  if (/^b\s/i.test(v) || v.length <= 12 && /[A-Za-z]/.test(v) && !/[0-9]{3,}/.test(v)) {
    return { glNum: "", groupCode: v };
  }
  return { glNum: v, groupCode: "" };
}

export type MapCsvOptions = {
  fallbackBudgetName?: string;
  fallbackFiscalYear?: string;
  catalog?: { accounts: string[]; groups: string[] };
  accountRows?: GlAccountHint[];
  groupRows?: { code: string; desc: string }[];
  lineMap?: GlBudgetLineMap;
  layout?: GlBudgetImportLayout;
  periodColumns?: { header: string; period: number }[];
  headerIssues?: GlBudgetImportIssue[];
};

export function mapCsvRows(table: CsvTable, mapping: GlBudgetImportMapping, options: MapCsvOptions): ImportPreview {
  const catalog = options.catalog || { accounts: [], groups: [] };
  const accountRows =
    options.accountRows ||
    catalog.accounts.map(function (glNum) {
      return { glNum: glNum, glDesc: "", groupCode: "" };
    });
  const groupRows =
    options.groupRows ||
    catalog.groups.map(function (code) {
      return { code: code, desc: code };
    });
  const lineMap = options.lineMap || emptyLineMap();
  const rows: ParsedImportRow[] = [];
  const issues: GlBudgetImportIssue[] = (options.headerIssues || []).slice();
  let errorCount = 0;
  let warningCount = 0;
  let validCount = 0;
  let duplicateCount = 0;
  let unknownCount = 0;
  const seen: Record<string, number> = {};

  for (let i = 0; i < table.rows.length; i++) {
    const raw = table.rows[i];
    const errors: string[] = [];
    const warnings: string[] = [];
    const budgetName = col(raw, table.headers, mapping.budgetName) || str(options.fallbackBudgetName);
    const fiscalYear =
      parseFiscalYearValue(col(raw, table.headers, mapping.fiscalYear)) || str(options.fallbackFiscalYear);
    let glNum = col(raw, table.headers, mapping.glNum);
    let groupCode = col(raw, table.headers, mapping.groupCode);
    const field = col(raw, table.headers, mapping.field);
    const sourceLabel = glNum || groupCode || field || col(raw, table.headers, mapping.glDesc);
    const sourceKey = lineMapKey(sourceLabel);
    if ((!glNum && !groupCode) && field) {
      const classified = classifyField(field, catalog, mapping.fieldKind || "auto");
      glNum = classified.glNum;
      groupCode = classified.groupCode;
    }
    let glDesc = col(raw, table.headers, mapping.glDesc);
    const mapped = sourceKey ? lineMap[sourceKey] : null;
    if (mapped && (mapped.glNum || mapped.groupCode) && mapped.match !== "unmapped") {
      if (mapped.glNum) glNum = mapped.glNum;
      if (mapped.groupCode) groupCode = mapped.groupCode;
      if (mapped.glDesc) glDesc = mapped.glDesc;
    } else if (sourceLabel && !glNum && !groupCode) {
      const suggested = suggestGlAccount(sourceLabel, { accounts: accountRows, groups: groupRows });
      if (suggested.glNum || suggested.groupCode) {
        glNum = suggested.glNum;
        groupCode = suggested.groupCode;
        if (suggested.glDesc && !glDesc) glDesc = suggested.glDesc;
      }
    }
    const periodRaw = col(raw, table.headers, mapping.period);
    const amountRaw = col(raw, table.headers, mapping.amount);
    const period = parsePeriodValue(periodRaw);
    const amountText = str(amountRaw);
    const amount = amountText ? parseGlMoney(amountRaw) : null;

    if (!budgetName) errors.push("Budget name is required");
    if (!fiscalYear) errors.push("Fiscal year is required");
    if (!glNum && !groupCode) errors.push("Field (GL account or group/dimension) is required");
    if (!periodRaw) errors.push("Period is required");
    else if (!period) errors.push("Period must be 1-12, P1-P12, a month name, or YYYY-MM");
    if (!amountText) errors.push("Amount is required");
    else if (amount == null || !Number.isFinite(amount)) errors.push("Amount is not a number");

    if (glNum && catalog.accounts.length) {
      let found = false;
      const lower = glNum.toLowerCase();
      for (let a = 0; a < catalog.accounts.length; a++) {
        if (catalog.accounts[a].toLowerCase() === lower) {
          found = true;
          glNum = catalog.accounts[a];
          break;
        }
      }
      if (!found) {
        const keepManual = mapped && mapped.match === "manual" && lineMapKey(mapped.glNum) === lineMapKey(glNum);
        if (keepManual) {
          warnings.push("GL account " + glNum + " is not in the tenant catalog — kept by mapping");
        } else {
          errors.push("Unknown GL account " + glNum + " — map this line to a catalog account");
          unknownCount += 1;
          issues.push({
            kind: "unknown_account",
            message: "Unknown GL account " + glNum,
            rowNumber: i + 2,
            sourceKey: sourceKey,
          });
        }
      }
    }
    if (groupCode && catalog.groups.length) {
      let found = false;
      const lower = groupCode.toLowerCase();
      for (let g = 0; g < catalog.groups.length; g++) {
        if (catalog.groups[g].toLowerCase() === lower) {
          found = true;
          groupCode = catalog.groups[g];
          break;
        }
      }
      if (!found && !glNum) {
        warnings.push("Group " + groupCode + " is not in nte_gl_group / nte_glb for this tenant");
      }
    }

    const key = [budgetName.toLowerCase(), fiscalYear, glNum.toLowerCase(), groupCode.toLowerCase(), String(period || "")].join("|");
    if (seen[key]) {
      warnings.push("Duplicate of row " + seen[key] + " — amounts will be summed on import");
      duplicateCount += 1;
      issues.push({
        kind: "duplicate",
        message: "Duplicate of row " + seen[key],
        rowNumber: i + 2,
        sourceKey: sourceKey,
      });
    } else seen[key] = i + 2;

    if (errors.length) {
      errorCount += 1;
      for (let e = 0; e < errors.length; e++) {
        if (errors[e].indexOf("Unknown GL account") >= 0) continue;
        issues.push({ kind: "row", message: errors[e], rowNumber: i + 2, sourceKey: sourceKey });
      }
    } else validCount += 1;
    if (warnings.length) warningCount += 1;

    rows.push({
      rowNumber: i + 2,
      budgetName: budgetName,
      fiscalYear: fiscalYear,
      glNum: glNum,
      groupCode: groupCode,
      glDesc: glDesc,
      period: period,
      amount: amount,
      sourceKey: sourceKey,
      sourceLabel: sourceLabel,
      errors: errors,
      warnings: warnings,
    });
  }

  return {
    rows: rows,
    errorCount: errorCount,
    warningCount: warningCount,
    validCount: validCount,
    duplicateCount: duplicateCount,
    unknownCount: unknownCount,
    mapping: mapping,
    layout: options.layout || "long",
    periodColumns: options.periodColumns || [],
    headerIssues: options.headerIssues || [],
    issues: issues,
    lineCandidates: buildLineCandidates(rows, accountRows, groupRows, lineMap),
  };
}

export function collapseValidRows(preview: ImportPreview) {
  const map: Record<
    string,
    {
      budgetName: string;
      fiscalYear: string;
      glNum: string;
      groupCode: string;
      glDesc: string;
      period: number;
      amount: number;
    }
  > = {};
  const order: string[] = [];
  for (let i = 0; i < preview.rows.length; i++) {
    const row = preview.rows[i];
    if (row.errors.length) continue;
    if (!row.period || row.amount == null) continue;
    const key = [row.budgetName.toLowerCase(), row.fiscalYear, row.glNum.toLowerCase(), row.groupCode.toLowerCase(), String(row.period)].join("|");
    if (!map[key]) {
      map[key] = {
        budgetName: row.budgetName,
        fiscalYear: row.fiscalYear,
        glNum: row.glNum,
        groupCode: row.groupCode,
        glDesc: row.glDesc,
        period: row.period,
        amount: 0,
      };
      order.push(key);
    }
    map[key].amount += row.amount;
    if (row.glDesc && !map[key].glDesc) map[key].glDesc = row.glDesc;
  }
  return order.map(function (key) {
    return map[key];
  });
}

export function mappingReady(
  mapping: GlBudgetImportMapping,
  hasFallbackBudget: boolean,
  hasFallbackYear: boolean,
  periodColumns?: { header: string; period: number }[]
) {
  const hasBudget = !!str(mapping.budgetName) || hasFallbackBudget;
  const hasYear = !!str(mapping.fiscalYear) || hasFallbackYear;
  const hasField = !!str(mapping.glNum) || !!str(mapping.groupCode) || !!str(mapping.field);
  const wide = !!(periodColumns && periodColumns.length >= 2);
  return hasBudget && hasYear && hasField && (wide || (!!str(mapping.period) && !!str(mapping.amount)));
}

export function detectPeriodColumns(headers: string[], mapping?: GlBudgetImportMapping) {
  const reserved: Record<string, boolean> = {};
  if (mapping) {
    const keys: (keyof GlBudgetImportMapping)[] = [
      "budgetName",
      "fiscalYear",
      "glNum",
      "groupCode",
      "field",
      "glDesc",
      "period",
      "amount",
    ];
    for (let i = 0; i < keys.length; i++) {
      const mapped = str(mapping[keys[i]]);
      if (mapped) reserved[mapped] = true;
    }
  }
  const out: { header: string; period: number }[] = [];
  const usedPeriod: Record<number, boolean> = {};
  for (let i = 0; i < headers.length; i++) {
    const header = headers[i];
    if (!header || reserved[header]) continue;
    if (mapping && (header === mapping.period || header === mapping.amount)) continue;
    const period = parsePeriodValue(header);
    if (!period || usedPeriod[period]) continue;
    usedPeriod[period] = true;
    out.push({ header: header, period: period });
  }
  out.sort(function (a, b) {
    return a.period - b.period;
  });
  return out;
}

export function unpivotWideTable(table: CsvTable, periodColumns: { header: string; period: number }[]): CsvTable {
  if (periodColumns.length < 2) return table;
  const periodSet: Record<string, boolean> = {};
  for (let i = 0; i < periodColumns.length; i++) periodSet[periodColumns[i].header] = true;
  const identity: string[] = [];
  for (let i = 0; i < table.headers.length; i++) {
    const header = table.headers[i];
    if (!header || periodSet[header]) continue;
    identity.push(header);
  }
  const headers = identity.concat(["period", "amount"]);
  const rows: string[][] = [];
  for (let r = 0; r < table.rows.length; r++) {
    const raw = table.rows[r];
    const base: string[] = [];
    for (let i = 0; i < identity.length; i++) base.push(col(raw, table.headers, identity[i]));
    for (let p = 0; p < periodColumns.length; p++) {
      const amount = col(raw, table.headers, periodColumns[p].header);
      if (!amount) continue;
      rows.push(base.concat([String(periodColumns[p].period), amount]));
    }
  }
  return { headers: headers, rows: rows };
}

export function collectHeaderIssues(
  headers: string[],
  mapping: GlBudgetImportMapping,
  periodColumns: { header: string; period: number }[],
  hasFallbackBudget: boolean,
  hasFallbackYear: boolean
): GlBudgetImportIssue[] {
  const issues: GlBudgetImportIssue[] = [];
  if (!headers.length) {
    issues.push({ kind: "header", message: "File has no header row" });
    return issues;
  }
  const named = headers.filter(Boolean);
  if (!named.length) {
    issues.push({ kind: "header", message: "Header row is empty" });
    return issues;
  }
  const hasField = !!str(mapping.glNum) || !!str(mapping.groupCode) || !!str(mapping.field);
  if (!hasField) {
    issues.push({
      kind: "header",
      message: "Map a GL account, group, or mixed field column. Expected headers like gl_num, account, or item.",
    });
  }
  const wide = periodColumns.length >= 2;
  if (!wide && !str(mapping.period)) {
    issues.push({
      kind: "header",
      message: "Map a period column (1-12, P1-P12, month name, or YYYY-MM), or use month columns for a wide Excel layout.",
    });
  }
  if (!wide && !str(mapping.amount)) {
    issues.push({
      kind: "header",
      message: "Map an amount column, or use month columns (Jan–Dec / P1–P12) for a wide Excel layout.",
    });
  }
  if (!str(mapping.budgetName) && !hasFallbackBudget) {
    issues.push({ kind: "header", message: "Map a budget name column, or pick / name a target budget." });
  }
  if (!str(mapping.fiscalYear) && !hasFallbackYear) {
    issues.push({ kind: "header", message: "Map a fiscal year column, or pick a target budget / year." });
  }
  return issues;
}

export function applySavedColumnMapping(headers: string[], saved: GlBudgetImportMapping, guessed: GlBudgetImportMapping) {
  const headerSet: Record<string, boolean> = {};
  for (let i = 0; i < headers.length; i++) headerSet[headers[i]] = true;
  const out = emptyMapping();
  const keys: (keyof GlBudgetImportMapping)[] = [
    "budgetName",
    "fiscalYear",
    "glNum",
    "groupCode",
    "field",
    "glDesc",
    "period",
    "amount",
  ];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const savedHeader = str(saved[key]);
    if (savedHeader && headerSet[savedHeader]) out[key] = savedHeader as never;
    else out[key] = guessed[key] as never;
  }
  out.fieldKind = saved.fieldKind || guessed.fieldKind || "auto";
  return out;
}

export function buildLineCandidates(
  rows: ParsedImportRow[],
  accountRows: GlAccountHint[],
  groupRows: { code: string; desc: string }[],
  lineMap: GlBudgetLineMap
): GlBudgetLineCandidate[] {
  const map: Record<string, GlBudgetLineCandidate> = {};
  const order: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const sourceKey = row.sourceKey || lineMapKey(row.glNum || row.groupCode || row.glDesc);
    if (!sourceKey) continue;
    if (!map[sourceKey]) {
      const mapped = lineMap[sourceKey];
      const suggested = suggestGlAccount(row.sourceLabel || row.glNum || row.groupCode, {
        accounts: accountRows,
        groups: groupRows,
      });
      const glNum = mapped && mapped.glNum ? mapped.glNum : suggested.glNum || row.glNum;
      const groupCode = mapped && mapped.groupCode ? mapped.groupCode : suggested.groupCode || row.groupCode;
      const match = mapped && mapped.match !== "unmapped" ? mapped.match : suggested.match;
      const unknown = row.errors.some(function (msg) {
        return msg.indexOf("Unknown GL account") >= 0;
      });
      map[sourceKey] = {
        sourceKey: sourceKey,
        sourceLabel: row.sourceLabel || row.glNum || row.groupCode || sourceKey,
        rowCount: 0,
        suggestedGlNum: glNum,
        suggestedGroupCode: groupCode,
        suggestedGlDesc: (mapped && mapped.glDesc) || suggested.glDesc || row.glDesc,
        match: match,
        mapped: !!(mapped && (mapped.glNum || mapped.groupCode) && mapped.match !== "unmapped"),
        unknown: unknown,
      };
      order.push(sourceKey);
    }
    map[sourceKey].rowCount += 1;
    if (row.errors.some(function (msg) {
      return msg.indexOf("Unknown GL account") >= 0;
    })) {
      map[sourceKey].unknown = true;
    }
  }
  return order.map(function (key) {
    return map[key];
  });
}

export function normalizeImportTable(
  table: CsvTable,
  mapping: GlBudgetImportMapping,
  options: { fallbackBudget?: boolean; fallbackYear?: boolean }
) {
  const periodColumns = detectPeriodColumns(table.headers, mapping);
  const wide = periodColumns.length >= 2 && (!str(mapping.period) || !str(mapping.amount));
  const headerIssues = collectHeaderIssues(
    table.headers,
    mapping,
    wide ? periodColumns : [],
    !!options.fallbackBudget,
    !!options.fallbackYear
  );
  if (!wide) {
    return {
      table: table,
      mapping: mapping,
      layout: "long" as GlBudgetImportLayout,
      periodColumns: periodColumns,
      headerIssues: headerIssues,
    };
  }
  const longTable = unpivotWideTable(table, periodColumns);
  const wideMapping: GlBudgetImportMapping = {
    budgetName: mapping.budgetName,
    fiscalYear: mapping.fiscalYear,
    glNum: mapping.glNum,
    groupCode: mapping.groupCode,
    field: mapping.field,
    fieldKind: mapping.fieldKind,
    glDesc: mapping.glDesc,
    period: "period",
    amount: "amount",
  };
  return {
    table: longTable,
    mapping: wideMapping,
    layout: "wide" as GlBudgetImportLayout,
    periodColumns: periodColumns,
    headerIssues: collectHeaderIssues(table.headers, mapping, periodColumns, !!options.fallbackBudget, !!options.fallbackYear),
  };
}
