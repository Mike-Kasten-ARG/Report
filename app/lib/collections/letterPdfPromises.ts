/**
 * Read-only promise notes for collection letter PDFs.
 * SELECT only — never CREATE / ALTER. Failures return {} so print still works.
 */
import { getSql } from "../db";
import { indexPromiseNotes, type LetterPromiseNote } from "./letterPromiseNotes";

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export async function loadLetterPromiseNotes(opts: {
  tenantId: string;
  invoiceIds: string[];
}): Promise<Record<string, LetterPromiseNote>> {
  const tenantId = text(opts.tenantId);
  const invoiceIds = Array.isArray(opts.invoiceIds) ? opts.invoiceIds : [];
  if (!tenantId || !invoiceIds.length) return {};
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT invoice_num, invoice_ids, amount, follow_up_at, status
      FROM public.collection_promises
      WHERE tenant_id = ${tenantId}::uuid
        AND LOWER(status) IN ('open', 'broken')
      ORDER BY follow_up_at ASC
      LIMIT 500
    `;
    const mapped: Array<{
      invoiceNum?: unknown;
      invoiceIds?: unknown;
      amount?: unknown;
      followUpAt?: unknown;
      status?: unknown;
    }> = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as Record<string, unknown>;
      mapped.push({
        invoiceNum: row.invoice_num,
        invoiceIds: row.invoice_ids,
        amount: row.amount,
        followUpAt: row.follow_up_at,
        status: row.status,
      });
    }
    const indexed = indexPromiseNotes(mapped);
    const wanted: Record<string, boolean> = {};
    for (let i = 0; i < invoiceIds.length; i++) {
      const key = text(invoiceIds[i]).toLowerCase();
      if (key) wanted[key] = true;
    }
    const out: Record<string, LetterPromiseNote> = {};
    const keys = Object.keys(indexed);
    for (let i = 0; i < keys.length; i++) {
      if (wanted[keys[i]]) out[keys[i]] = indexed[keys[i]];
    }
    return out;
  } catch {
    return {};
  }
}

export type { LetterPromiseNote } from "./letterPromiseNotes";
