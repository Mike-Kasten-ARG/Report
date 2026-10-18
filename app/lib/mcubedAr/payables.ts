import { newId } from "../askSaved/ids";
import { requireIsoOrToday } from "./ledger";
import { ArHttpError } from "./errors";
import { asInt, asIsoDay, asIsoStamp, asNullableText, asText, getArSql } from "./sql";
import type { ArActor, PayableRow } from "./types";

function mapPayable(row: Record<string, unknown>): PayableRow {
  return {
    id: asText(row.id),
    paidDate: asIsoDay(row.paid_date),
    payee: asText(row.payee),
    amountCents: asInt(row.amount_cents),
    memo: asNullableText(row.memo),
    voidedAt: row.voided_at == null ? null : asIsoStamp(row.voided_at),
    voidReason: asNullableText(row.void_reason),
    voidedBy: asNullableText(row.voided_by),
  };
}

export async function listPayables(): Promise<PayableRow[]> {
  const sql = getArSql();
  const rows = await sql`
    SELECT id, paid_date, payee, amount_cents, memo, voided_at, voided_by, void_reason
    FROM public.mcubed_ar_payables
    ORDER BY paid_date DESC, created_at DESC
  `;
  const out: PayableRow[] = [];
  for (let i = 0; i < rows.length; i++) out.push(mapPayable(rows[i]));
  return out;
}

export async function createPayable(
  input: { paidDate?: unknown; payee: unknown; amountCents: unknown; memo?: unknown },
  actor: ArActor
): Promise<PayableRow> {
  const payee = asText(input.payee);
  if (!payee) throw new ArHttpError(400, "payee is required");
  const amountCents = asInt(input.amountCents);
  if (!Number.isFinite(Number(input.amountCents)) || amountCents <= 0) {
    throw new ArHttpError(400, "amountCents must be a positive integer");
  }
  const paidDate = requireIsoOrToday(input.paidDate, "paidDate");
  const memo = asNullableText(input.memo);
  const payableId = newId();
  const ledgerId = newId();
  const sql = getArSql();
  const rows = await sql`
    WITH pay AS (
      INSERT INTO public.mcubed_ar_payables (
        id, paid_date, payee, amount_cents, memo, created_by, created_at
      )
      VALUES (
        ${payableId}::uuid, ${paidDate}::date, ${payee}, ${amountCents}::bigint, ${memo},
        ${actor.userId}, now()
      )
      RETURNING id, paid_date, payee, amount_cents, memo, voided_at, voided_by, void_reason
    ),
    led AS (
      INSERT INTO public.mcubed_ar_ledger (
        id, entry_type, amount_cents, ref_table, ref_id, effective_date, memo, created_by, created_at
      )
      SELECT
        ${ledgerId}::uuid,
        'payable',
        -pay.amount_cents,
        'mcubed_ar_payables',
        pay.id,
        pay.paid_date,
        pay.memo,
        ${actor.userId},
        now()
      FROM pay
      RETURNING id
    )
    SELECT pay.* FROM pay
  `;
  if (!rows || !rows[0]) throw new ArHttpError(500, "Failed to create payable");
  return mapPayable(rows[0]);
}

export async function voidPayable(
  id: string,
  input: { reason?: unknown },
  actor: ArActor
): Promise<PayableRow> {
  const reason = asText(input.reason);
  if (!reason) throw new ArHttpError(400, "reason is required");
  const payableId = asText(id);
  if (!payableId) throw new ArHttpError(400, "id is required");
  const ledgerId = newId();
  const sql = getArSql();
  const existing = await sql`
    SELECT id, paid_date, payee, amount_cents, memo, voided_at, voided_by, void_reason
    FROM public.mcubed_ar_payables
    WHERE id = ${payableId}::uuid
    LIMIT 1
  `;
  if (!existing || !existing[0]) throw new ArHttpError(404, "Payable not found");
  if (existing[0].voided_at) throw new ArHttpError(409, "Payable already voided");
  const rows = await sql`
    WITH current AS (
      SELECT * FROM public.mcubed_ar_payables
      WHERE id = ${payableId}::uuid AND voided_at IS NULL
    ),
    upd AS (
      UPDATE public.mcubed_ar_payables p
      SET voided_at = now(),
          voided_by = ${actor.userId},
          void_reason = ${reason}
      FROM current
      WHERE p.id = current.id
      RETURNING p.id, p.paid_date, p.payee, p.amount_cents, p.memo, p.voided_at, p.voided_by, p.void_reason
    ),
    led AS (
      INSERT INTO public.mcubed_ar_ledger (
        id, entry_type, amount_cents, ref_table, ref_id, effective_date, memo, created_by, created_at
      )
      SELECT
        ${ledgerId}::uuid,
        'payable_void',
        current.amount_cents,
        'mcubed_ar_payables',
        current.id,
        current.paid_date,
        ${reason},
        ${actor.userId},
        now()
      FROM current
      RETURNING id
    )
    SELECT upd.* FROM upd
  `;
  if (!rows || !rows[0]) throw new ArHttpError(409, "Payable already voided");
  return mapPayable(rows[0]);
}
