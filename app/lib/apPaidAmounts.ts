/**
 * AP Payments amount grain.
 *
 * `nte_accounting_payments_ap` is one row per invoice application on a check.
 * Inform/Eclipse denormalizes the check-register amount onto every application
 * row as `payment_amount`. `SUM(payment_amount)` therefore multiplies each
 * check by the number of invoices it pays (issue #516: yb GOOD LITE check
 * 033714 / $665 shown as $665 on both $420 and $245 invoices → $1,330).
 *
 * There is no check-header-to-invoice-line join in this app. The invoice_paid
 * lookup is grouped to one row per (tenant, invoice) and does not fan out.
 * The header amount is already on the application row. On tenant yb, `net_amt`
 * is the cash applied to that invoice; `payment_amount` still repeats.
 *
 * - payment_amount = check register total (header; repeats per invoice)
 * - net_amt        = cash applied to this invoice
 * - invoice_amount = invoice total
 * - disc_amt       = discount taken on this invoice
 *
 * Headline Paid $ (`apPaidAmt`) is a check-register total: one
 * `payment_amount` per (tenant, check_num, check_date, vendor, bank), falling
 * back to SUM(applied) when the header amount is missing. Invoice rows show
 * applied cash, never the check header. Frozen AP MoM `paidAmt` is captured
 * from `/api/ap/paid`; new captures pick up this grain. Stored snapshots are
 * not rewritten.
 */

export type ApPaymentApplication = {
  tenantTag?: string | null;
  checkNum?: string | null;
  checkDate?: string | Date | null;
  vendorNum?: string | null;
  bank?: string | null;
  invoiceNum?: string | null;
  paymentAmount: number | null;
  netAmt: number | null;
  invoiceAmount: number | null;
  discAmt: number | null;
  apCash?: number | null;
};

export type ApPaymentRowView = {
  invoiceNum: string | null;
  checkNum: string | null;
  applied: number;
  discount: number;
  invoiceAmount: number;
  checkAmount: number | null;
};

export const AP_MOM_PAID_AMT_NOTE =
  "Paid $ on frozen AP MoM snapshots captured before the check-register fix may overstate payments when one check covers several invoices. New captures count each check once. Stored snapshots are not rewritten.";

/** SQL CASE over already-parsed numeric columns on a payments_ap application row. */
export const AP_APPLIED_SQL = `CASE
              WHEN net_amt IS NOT NULL
               AND check_amount IS NOT NULL
               AND check_amount <> 0
               AND net_amt = check_amount
               AND invoice_amount IS NOT NULL
               AND invoice_amount <> check_amount
              THEN GREATEST(invoice_amount - COALESCE(discount, 0), 0)
              ELSE COALESCE(
                net_amt,
                CASE WHEN invoice_amount IS NOT NULL THEN GREATEST(invoice_amount - COALESCE(discount, 0), 0) END,
                ap_cash,
                0
              )
            END`;

export const AP_CHECK_KEY_GROUP_BY =
  "GROUP BY tenant_tag, COALESCE(check_num, ''), check_date, COALESCE(vendor_num, ''), COALESCE(bank, '')";

export const AP_CHECK_PAID_EXPR = "COALESCE(NULLIF(MAX(check_amount), 0), SUM(applied))";

export function apCheckRegisterPaidSql(fromAlias: string): string {
  return (
    "COALESCE((SELECT SUM(check_paid) FROM (SELECT " +
    AP_CHECK_PAID_EXPR +
    " as check_paid FROM " +
    fromAlias +
    " " +
    AP_CHECK_KEY_GROUP_BY +
    ") ap_checks), 0)"
  );
}

function asNum(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

function dateKey(value: string | Date | null | undefined): string {
  if (value == null || value === "") return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

export function checkRegisterKey(row: ApPaymentApplication): string {
  return [
    String(row.tenantTag || ""),
    String(row.checkNum || ""),
    dateKey(row.checkDate),
    String(row.vendorNum || ""),
    String(row.bank || ""),
  ].join("|");
}

export function discountAmount(row: ApPaymentApplication): number {
  const disc = asNum(row.discAmt);
  return disc == null ? 0 : disc;
}

export function appliedAmount(row: ApPaymentApplication): number {
  const checkAmt = asNum(row.paymentAmount);
  const net = asNum(row.netAmt);
  const invoice = asNum(row.invoiceAmount);
  const disc = discountAmount(row);
  const apCash = asNum(row.apCash);
  if (
    net != null &&
    checkAmt != null &&
    checkAmt !== 0 &&
    net === checkAmt &&
    invoice != null &&
    invoice !== checkAmt
  ) {
    return Math.max(invoice - disc, 0);
  }
  if (net != null) return net;
  if (invoice != null) return Math.max(invoice - disc, 0);
  if (apCash != null) return apCash;
  return 0;
}

export function checkHeaderAmount(row: ApPaymentApplication): number {
  const n = asNum(row.paymentAmount);
  return n == null ? 0 : n;
}

export function presentApPaymentRows(rows: ApPaymentApplication[]): ApPaymentRowView[] {
  const groups: Record<string, { checkAmount: number; applied: number }> = {};
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const key = checkRegisterKey(row);
    if (!groups[key]) groups[key] = { checkAmount: 0, applied: 0 };
    const checkAmt = checkHeaderAmount(row);
    if (checkAmt > groups[key].checkAmount) groups[key].checkAmount = checkAmt;
    groups[key].applied += appliedAmount(row);
  }
  const seen: Record<string, boolean> = {};
  const out: ApPaymentRowView[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const key = checkRegisterKey(row);
    const g = groups[key];
    let checkOnce: number | null = null;
    if (!seen[key]) {
      seen[key] = true;
      checkOnce = g.checkAmount !== 0 ? g.checkAmount : g.applied;
    }
    out.push({
      invoiceNum: row.invoiceNum == null ? null : String(row.invoiceNum),
      checkNum: row.checkNum == null ? null : String(row.checkNum),
      applied: appliedAmount(row),
      discount: discountAmount(row),
      invoiceAmount: asNum(row.invoiceAmount) || 0,
      checkAmount: checkOnce,
    });
  }
  return out;
}

export function apPaidCheckRegisterTotal(rows: ApPaymentApplication[]): number {
  const groups: Record<string, { checkAmount: number; applied: number }> = {};
  const order: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const key = checkRegisterKey(row);
    if (!groups[key]) {
      groups[key] = { checkAmount: 0, applied: 0 };
      order.push(key);
    }
    const checkAmt = checkHeaderAmount(row);
    if (checkAmt > groups[key].checkAmount) groups[key].checkAmount = checkAmt;
    groups[key].applied += appliedAmount(row);
  }
  let total = 0;
  for (let i = 0; i < order.length; i++) {
    const g = groups[order[i]];
    total += g.checkAmount !== 0 ? g.checkAmount : g.applied;
  }
  return total;
}

export function apPaidAppliedTotal(rows: ApPaymentApplication[]): number {
  let total = 0;
  for (let i = 0; i < rows.length; i++) total += appliedAmount(rows[i]);
  return total;
}
