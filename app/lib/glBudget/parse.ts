import { emptyMapping, guessMapping, parseCsv, type CsvTable } from "./csv";
import { isLegacyXlsBuffer, isXlsxBuffer, looksLikeZipText, parseXlsxTable } from "./xlsx";

export type BudgetFileSource = "csv" | "xlsx";

export type ParsedBudgetFile = {
  table: CsvTable;
  source: BudgetFileSource;
  fileName: string;
};

function looksLikeCsv(fileName: string) {
  return /\.(csv|txt|tsv)$/i.test(fileName);
}

function looksLikeXlsx(fileName: string) {
  return /\.xlsx$/i.test(fileName);
}

function looksLikeXls(fileName: string) {
  return /\.xls$/i.test(fileName) && !/\.xlsx$/i.test(fileName);
}

export function decodeBudgetFileBase64(value: string) {
  const raw = String(value || "").replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
  if (!raw) return Buffer.alloc(0);
  return Buffer.from(raw, "base64");
}

export function parseBudgetFile(input: {
  text?: string;
  buffer?: Buffer;
  fileName?: string;
}): ParsedBudgetFile {
  const fileName = String(input.fileName || "").trim() || "budget.csv";
  if (input.buffer && input.buffer.length) {
    if (isLegacyXlsBuffer(input.buffer) || looksLikeXls(fileName)) {
      throw new Error("Old .xls workbooks are not supported. Save as .xlsx or CSV.");
    }
    if (isXlsxBuffer(input.buffer) || looksLikeXlsx(fileName)) {
      return { table: parseXlsxTable(input.buffer), source: "xlsx", fileName: fileName };
    }
    return {
      table: parseCsv(input.buffer.toString("utf8")),
      source: "csv",
      fileName: fileName,
    };
  }
  const text = String(input.text || "");
  if (!text.trim()) throw new Error("Upload an Excel/CSV file or paste CSV text");
  if (looksLikeZipText(text) || looksLikeXlsx(fileName)) {
    throw new Error("This looks like an Excel workbook. Upload the .xlsx file instead of pasting it.");
  }
  if (looksLikeXls(fileName)) {
    throw new Error("Old .xls workbooks are not supported. Save as .xlsx or CSV.");
  }
  if (looksLikeCsv(fileName) || !fileName) {
    return { table: parseCsv(text), source: "csv", fileName: fileName || "paste.csv" };
  }
  return { table: parseCsv(text), source: "csv", fileName: fileName };
}

export function mergeColumnMapping(
  headers: string[],
  incoming: ReturnType<typeof emptyMapping>,
  saved?: ReturnType<typeof emptyMapping> | null
) {
  const guessed = guessMapping(headers);
  const base = saved
    ? {
        budgetName: incoming.budgetName || (headers.indexOf(saved.budgetName) >= 0 ? saved.budgetName : guessed.budgetName),
        fiscalYear: incoming.fiscalYear || (headers.indexOf(saved.fiscalYear) >= 0 ? saved.fiscalYear : guessed.fiscalYear),
        glNum: incoming.glNum || (headers.indexOf(saved.glNum) >= 0 ? saved.glNum : guessed.glNum),
        groupCode: incoming.groupCode || (headers.indexOf(saved.groupCode) >= 0 ? saved.groupCode : guessed.groupCode),
        field: incoming.field || (headers.indexOf(saved.field) >= 0 ? saved.field : guessed.field),
        fieldKind: incoming.fieldKind || saved.fieldKind || "auto",
        glDesc: incoming.glDesc || (headers.indexOf(saved.glDesc) >= 0 ? saved.glDesc : guessed.glDesc),
        period: incoming.period || (headers.indexOf(saved.period) >= 0 ? saved.period : guessed.period),
        amount: incoming.amount || (headers.indexOf(saved.amount) >= 0 ? saved.amount : guessed.amount),
      }
    : {
        budgetName: incoming.budgetName || guessed.budgetName,
        fiscalYear: incoming.fiscalYear || guessed.fiscalYear,
        glNum: incoming.glNum || guessed.glNum,
        groupCode: incoming.groupCode || guessed.groupCode,
        field: incoming.field || guessed.field,
        fieldKind: incoming.fieldKind || "auto",
        glDesc: incoming.glDesc || guessed.glDesc,
        period: incoming.period || guessed.period,
        amount: incoming.amount || guessed.amount,
      };
  return base;
}
