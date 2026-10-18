import { newId } from "../askSaved/ids";
import { requireIsoDate, todayEt } from "./dates";
import { ArHttpError } from "./errors";
import { asInt, asIsoDay, asIsoStamp, asNullableText, asText, arTransaction, getArSql } from "./sql";
import { MCUBED_AR_BALANCE_LOCK, type ArActor, type BalanceAuditRow, type LedgerRow } from "./types";
import { requireRequiredNumber } from "./validate";

export async function getBalance(): Promise<number> {
  const sql = getArSql();
  const rows = await sql`
    SELECT COALESCE(SUM(amount_cents), 0)::bigint AS balance_cents
    FROM public.mcubed_ar_ledger
  `;
  return asInt(rows && rows[0] ? rows[0].balance_cents : 0);
}

function mapLedger(row: Record<string, unknown>): LedgerRow {
  return {
    id: asText(row.id),
    entryType: asText(row.entry_type) as LedgerRow["entryType"],
    amountCents: asInt(row.amount_cents),
    runningBalanceCents: asInt(row.running_balance_cents),
    effectiveDate: asIsoDay(row.effective_date),
    memo: asNullableText(row.memo),
    refTable: asNullableText(row.ref_table),
    refId: asNullableText(row.ref_id),
    createdBy: asNullableText(row.created_by),
    createdAt: asIsoStamp(row.created_at != null ? row.created_at : row.created_at_key),
  };
}

function decodeLedgerCursor(cursor: string): { createdAt: string; id: string } | null {
  const text = asText(cursor);
  const split = text.lastIndexOf("|");
  if (split <= 0 || split === text.length - 1) return null;
  return { createdAt: text.slice(0, split), id: text.slice(split + 1) };
}

export async function listLedger(opts?: {
  limit?: number;
  cursor?: string | null;
}): Promise<{ rows: LedgerRow[]; nextCursor: string | null }> {
  const limit = Math.max(1, Math.min(200, asInt(opts && opts.limit) || 50));
  const decoded = opts && opts.cursor ? decodeLedgerCursor(String(opts.cursor)) : null;
  const sql = getArSql();
  const rows = decoded
    ? await sql`
        WITH numbered AS (
          SELECT
            l.id, l.entry_type, l.amount_cents, l.ref_table, l.ref_id,
            l.effective_date, l.memo, l.created_by, l.created_at,
            l.created_at::text AS created_at_key,
            SUM(l.amount_cents) OVER (
              ORDER BY l.created_at ASC, l.id ASC
            ) AS running_balance_cents
          FROM public.mcubed_ar_ledger l
        )
        SELECT * FROM numbered
        WHERE (created_at_key::timestamptz, id) < (${decoded.createdAt}::timestamptz, ${decoded.id}::uuid)
        ORDER BY created_at_key::timestamptz DESC, id DESC
        LIMIT ${limit + 1}::int
      `
    : await sql`
        WITH numbered AS (
          SELECT
            l.id, l.entry_type, l.amount_cents, l.ref_table, l.ref_id,
            l.effective_date, l.memo, l.created_by, l.created_at,
            l.created_at::text AS created_at_key,
            SUM(l.amount_cents) OVER (
              ORDER BY l.created_at ASC, l.id ASC
            ) AS running_balance_cents
          FROM public.mcubed_ar_ledger l
        )
        SELECT * FROM numbered
        ORDER BY created_at_key::timestamptz DESC, id DESC
        LIMIT ${limit + 1}::int
      `;
  const mapped: LedgerRow[] = [];
  for (let i = 0; i < rows.length && i < limit; i++) mapped.push(mapLedger(rows[i]));
  let nextCursor: string | null = null;
  if (rows.length > limit && mapped.length) {
    const last = rows[mapped.length - 1];
    nextCursor = asText(last.created_at_key || last.created_at) + "|" + asText(last.id);
  }
  return { rows: mapped, nextCursor };
}

export async function setBalance(
  input: { newBalanceCents: unknown; note: unknown },
  actor: ArActor
): Promise<{ balanceCents: number; auditId: string }> {
  const note = asText(input.note);
  if (!note) throw new ArHttpError(400, "note is required");
  const newBalanceCents = requireRequiredNumber(input.newBalanceCents, "newBalanceCents");
  const ledgerId = newId();
  const auditId = newId();
  const effectiveDate = todayEt();
  const sql = getArSql();
  const results = await arTransaction([
    sql`SELECT pg_advisory_xact_lock(${MCUBED_AR_BALANCE_LOCK}::bigint)`,
    sql`
      WITH bal AS (
        SELECT COALESCE(SUM(amount_cents), 0)::bigint AS old_cents
        FROM public.mcubed_ar_ledger
      ),
      led AS (
        INSERT INTO public.mcubed_ar_ledger (
          id, entry_type, amount_cents, ref_table, ref_id, effective_date, memo, created_by, created_at
        )
        SELECT
          ${ledgerId}::uuid,
          'adjustment',
          ${newBalanceCents}::bigint - bal.old_cents,
          'mcubed_ar_balance_audit',
          ${auditId}::uuid,
          ${effectiveDate}::date,
          ${note},
          ${actor.userId},
          now()
        FROM bal
        RETURNING id
      ),
      aud AS (
        INSERT INTO public.mcubed_ar_balance_audit (
          id, old_cents, new_cents, delta_cents, note, user_id, username, created_at, ledger_id
        )
        SELECT
          ${auditId}::uuid,
          bal.old_cents,
          ${newBalanceCents}::bigint,
          ${newBalanceCents}::bigint - bal.old_cents,
          ${note},
          ${actor.userId},
          ${actor.username},
          now(),
          led.id
        FROM bal, led
        RETURNING id, new_cents
      )
      SELECT id AS audit_id, new_cents AS balance_cents FROM aud
    `,
  ]);
  const rows = results[1] || [];
  if (!rows || !rows[0]) throw new ArHttpError(500, "Failed to update balance");
  return { balanceCents: asInt(rows[0].balance_cents), auditId: asText(rows[0].audit_id) };
}

export async function listBalanceAudit(): Promise<BalanceAuditRow[]> {
  const sql = getArSql();
  const rows = await sql`
    SELECT id, old_cents, new_cents, delta_cents, note, username, created_at::text AS created_at
    FROM public.mcubed_ar_balance_audit
    ORDER BY created_at DESC, id DESC
  `;
  const out: BalanceAuditRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    out.push({
      id: asText(row.id),
      oldCents: asInt(row.old_cents),
      newCents: asInt(row.new_cents),
      deltaCents: asInt(row.delta_cents),
      note: asText(row.note),
      username: asNullableText(row.username),
      createdAt: asText(row.created_at),
    });
  }
  return out;
}

export function requireIsoOrToday(raw: unknown, field: string): string {
  if (raw == null || String(raw).trim() === "") return todayEt();
  return requireIsoDate(raw, field);
}
