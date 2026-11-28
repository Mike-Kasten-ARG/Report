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

export const INVOICE_CSV_TEXT_COLUMNS: InvoiceCsvColumn[] = [
  "invoice_date",
  "status",
  "customer_name",
  "customer_email",
  "option_name",
  "line_description",
  "pending_sync",
];

const TEXT_COLUMNS: { [K in InvoiceCsvColumn]?: true } = {
  invoice_date: true,
  status: true,
  customer_name: true,
  customer_email: true,
  option_name: true,
  line_description: true,
  pending_sync: true,
};

/** Formula / whitespace prefix. Text cells only — never money. */
const TEXT_GUARD = /^[=+\-@\t\r\n ]/;

export function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  if (/[",\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
  return text;
}

export function csvTextCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (TEXT_GUARD.test(text)) text = "'" + text;
  return csvCell(text);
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
      return TEXT_COLUMNS[col] ? csvTextCell(row[col]) : csvCell(row[col]);
    }).join(",");
  });
  return [header].concat(body).join("\n") + (body.length ? "\n" : "");
}
