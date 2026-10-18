import { monthStart, todayEt } from "./dates";
import { asInt, getArSql } from "./sql";
import type { ArSummary } from "./types";

export async function getArSummary(now = new Date()): Promise<ArSummary> {
  const asOf = todayEt(now);
  const start = monthStart(asOf);
  const sql = getArSql();
  const [balance, open, paid, payables] = await Promise.all([
    sql`
      SELECT COALESCE(SUM(amount_cents), 0)::bigint AS balance_cents
      FROM public.mcubed_ar_ledger
    `,
    sql`
      SELECT COUNT(*)::bigint AS n, COALESCE(SUM(amount_cents), 0)::bigint AS total_cents
      FROM public.mcubed_ar_invoices
      WHERE status = 'open'
    `,
    sql`
      SELECT COALESCE(SUM(amount_cents), 0)::bigint AS paid_mtd_cents
      FROM public.mcubed_ar_ledger
      WHERE entry_type IN ('invoice_paid', 'invoice_unpaid')
        AND effective_date >= ${start}::date
        AND effective_date <= ${asOf}::date
    `,
    sql`
      SELECT COALESCE(SUM(amount_cents), 0)::bigint AS payables_mtd_cents
      FROM public.mcubed_ar_payables
      WHERE voided_at IS NULL
        AND paid_date >= ${start}::date
        AND paid_date <= ${asOf}::date
    `,
  ]);
  return {
    balanceCents: asInt(balance && balance[0] ? balance[0].balance_cents : 0),
    asOf,
    openInvoices: {
      count: asInt(open && open[0] ? open[0].n : 0),
      totalCents: asInt(open && open[0] ? open[0].total_cents : 0),
    },
    paidMtdCents: asInt(paid && paid[0] ? paid[0].paid_mtd_cents : 0),
    payablesMtdCents: asInt(payables && payables[0] ? payables[0].payables_mtd_cents : 0),
  };
}
