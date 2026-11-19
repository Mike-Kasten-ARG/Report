import { BUDGET_SETUP_USER } from "./schema";

export { BUDGET_SETUP_USER };

export const GL_BUDGET_CLIENT_400 = new Set([
  "Budget name is required",
  "Fiscal year is required",
  "Budget was not created",
  "That version already exists for this budget",
  "Budget version was not created",
  "Budget import map was not saved",
  "Old .xls workbooks are not supported. Save as .xlsx or CSV.",
  "Upload an Excel/CSV file or paste CSV text",
  "This looks like an Excel workbook. Upload the .xlsx file instead of pasting it.",
  "Excel workbook uses an unsupported zip compression",
  "Not a valid Excel workbook (.xlsx)",
  "Excel workbook zip directory is damaged",
  "Excel workbook zip entry is damaged",
  "File is not an Excel workbook (.xlsx)",
  "Excel workbook has no worksheet",
]);

export const GL_BUDGET_CLIENT_404 = new Set(["Budget not found"]);
