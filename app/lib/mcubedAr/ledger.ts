import { newId } from "../askSaved/ids";
import { requireIsoDate, todayEt } from "./dates";
import { ArHttpError } from "./errors";
import { asInt, asIsoDay, asIsoStamp, asNullableText, asText, getArSql } from "./sql";
import type { ArActor, BalanceAuditRow, LedgerRow } from "./types";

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
    createdAt: asIsoStamp(row.created_at),
  };
}

export async function listLedger(opts?: {
  limit?: number;
  cursor?: string | null;
}): Promise<{ rows: LedgerRow[]; nextCursor: string | null }> {
  const limit = Math.max(1, Math.min(200, asInt(opts && opts.limit) || 50));
  const cursor = asText(opts && opts.cursor);
  let cursorDate: string | null = null;
  let cursorAt: string | null = null;
  let cursorId: string | null = null;
  if (cursor) {
    const parts = cursor.split("|");
    if (parts.length >= 3) {
      cursorDate = parts[0];
      cursorAt = parts[1];
      cursorId = parts.slice(2).join("|");
    }
  }
  const sql = getArSql();
  const rows = cursorDate
    ? await sql`
        WITH numbered AS (
          SELECT
            l.id, l.entry_type, l.amount_cents, l.ref_table, l.ref_id,
            l.effective_date, l.memo, l.created_by, l.created_at,
            SUM(l.amount_cents) OVER (
              ORDER BY l.effective_date ASC, l.created_at ASC, l.id ASC
            ) AS running_balance_cents
          FROM public.mcubed_ar_ledger l
        )
        SELECT * FROM numbered
        WHERE (effective_date, created_at, id) < (${cursorDate}::date, ${cursorAt}::timestamptz, ${cursorId}::uuid)
        ORDER BY effective_date DESC, created_at DESC, id DESC
        LIMIT ${limit + 1}::int
      `
    : await sql`
        WITH numbered AS (
          SELECT
            l.id, l.entry_type, l.amount_cents, l.ref_table, l.ref_id,
            l.effective_date, l.memo, l.created_by, l.created_at,
            SUM(l.amount_cents) OVER (
              ORDER BY l.effective_date ASC, l.created_at ASC, l.id ASC
            ) AS running_balance_cents
          FROM public.mcubed_ar_ledger l
        )
        SELECT * FROM numbered
        ORDER BY effective_date DESC, created_at DESC, id DESC
        LIMIT ${limit + 1}::int
      `;
  const mapped: LedgerRow[] = [];
  for (let i = 0; i < rows.length && i < limit; i++) mapped.push(mapLedger(rows[i]));
  let nextCursor: string | null = null;
  if (rows.length > limit && mapped.length) {
    const last = mapped[mapped.length - 1];
    nextCursor = last.effectiveDate + "|" + last.createdAt + "|" + last.id;
  }
  return { rows: mapped, nextCursor };
}

export async function setBalance(
  input: { newBalanceCents: unknown; note: unknown },
  actor: ArActor
): Promise<{ balanceCents: number; auditId: string }> {
  const note = asText(input.note);
  if (!note) throw new ArHttpError(400, "note is required");
  const newBalanceCents = asInt(input.newBalanceCents);
  if (!Number.isFinite(Number(input.newBalanceCents)) && input.newBalanceCents !== 0) {
    throw new ArHttpError(400, "newBalanceCents is required");
  }
  const ledgerId = newId();
  const auditId = newId();
  const effectiveDate = todayEt();
  const sql = getArSql();
  const rows = await sql`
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
  `;
  if (!rows || !rows[0]) throw new ArHttpError(500, "Failed to update balance");
  return { balanceCents: asInt(rows[0].balance_cents), auditId: asText(rows[0].audit_id) };
}

export async function listBalanceAudit(): Promise<BalanceAuditRow[]> {
  const sql = getArSql();
  const rows = await sql`
    SELECT id, old_cents, new_cents, delta_cents, note, username, created_at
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
      createdAt: asIsoStamp(row.created_at),
    });
  }
  return out;
}

export function requireIsoOrToday(raw: unknown, field: string): string {
  if (raw == null || String(raw).trim() === "") return todayEt();
  return requireIsoDate(raw, field);
}
