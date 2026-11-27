/** Stable CSV columns for D invoice emails. Cents are two-decimal strings. */

export const INVOICE_CSV_COLUMNS = [
  "invoice_number",
  "invoice_date",
  "status",
  "customer_name",
  "customer_email",
  "job_number",
  "estimate_number",
  "option_name",
  "line_description",
  "qty",
  "line_amount",
  "line_taxable",
  "subtotal",
  "tax_rate",
  "tax",
  "total",
  "paid_total",
  "balance",
  "pending_sync",
] as const;

export type InvoiceCsvColumn = (typeof INVOICE_CSV_COLUMNS)[number];
export type InvoiceCsvRow = Record<InvoiceCsvColumn, string>;

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (FORMULA_PREFIX.test(text)) text = "'" + text;
  if (/[",\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
  return text;
}

export function csvMoney(value: unknown): string {
  const n = Number(value);
  const x = Number.isFinite(n) ? n : 0;
  return (Math.round(x * 100) / 100).toFixed(2);
}

export function csvQty(value: unknown): string {
  const n = Number(value);
  const x = Number.isFinite(n) ? n : 0;
  return String(Math.round(x * 100) / 100);
}

export function csvBool(value: unknown): string {
  return value ? "true" : "false";
}

export function invoiceCsv(rows: InvoiceCsvRow[]): string {
  const header = INVOICE_CSV_COLUMNS.join(",");
  const body = rows.map(function (row) {
    return INVOICE_CSV_COLUMNS.map(function (col) {
      return csvCell(row[col]);
    }).join(",");
  });
  return [header].concat(body).join("\n") + (body.length ? "\n" : "");
}
