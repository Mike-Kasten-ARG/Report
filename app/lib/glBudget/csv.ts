import { fiscalYearNum, parseGlDate, parseGlMoney } from "../glLib";
import type { GlBudgetImportMapping } from "./types";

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
  errors: string[];
  warnings: string[];
};

export type ImportPreview = {
  rows: ParsedImportRow[];
  errorCount: number;
  warningCount: number;
  validCount: number;
  mapping: GlBudgetImportMapping;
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

export function mapCsvRows(
  table: CsvTable,
  mapping: GlBudgetImportMapping,
  options: {
    fallbackBudgetName?: string;
    fallbackFiscalYear?: string;
    catalog?: { accounts: string[]; groups: string[] };
  }
): ImportPreview {
  const catalog = options.catalog || { accounts: [], groups: [] };
  const rows: ParsedImportRow[] = [];
  let errorCount = 0;
  let warningCount = 0;
  let validCount = 0;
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
    if ((!glNum && !groupCode) && field) {
      const classified = classifyField(field, catalog, mapping.fieldKind || "auto");
      glNum = classified.glNum;
      groupCode = classified.groupCode;
    }
    const glDesc = col(raw, table.headers, mapping.glDesc);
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
      if (!found) warnings.push("GL account " + glNum + " is not in nte_glb for this tenant");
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
      if (!found) warnings.push("Group " + groupCode + " is not in nte_gl_group / nte_glb for this tenant");
    }

    const key = [budgetName.toLowerCase(), fiscalYear, glNum.toLowerCase(), groupCode.toLowerCase(), String(period || "")].join("|");
    if (seen[key]) warnings.push("Duplicate of row " + seen[key] + " — amounts will be summed on import");
    else seen[key] = i + 2;

    if (errors.length) errorCount += 1;
    else validCount += 1;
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
      errors: errors,
      warnings: warnings,
    });
  }

  return {
    rows: rows,
    errorCount: errorCount,
    warningCount: warningCount,
    validCount: validCount,
    mapping: mapping,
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

export function mappingReady(mapping: GlBudgetImportMapping, hasFallbackBudget: boolean, hasFallbackYear: boolean) {
  const hasBudget = !!str(mapping.budgetName) || hasFallbackBudget;
  const hasYear = !!str(mapping.fiscalYear) || hasFallbackYear;
  const hasField = !!str(mapping.glNum) || !!str(mapping.groupCode) || !!str(mapping.field);
  return hasBudget && hasYear && hasField && !!str(mapping.period) && !!str(mapping.amount);
}
