import { MCUBED_AR_COUNTER_ID } from "./types";
import type { ArSql } from "./sql";

export function formatInvoiceNumber(n: number): string {
  const raw = Number.isFinite(n) ? Math.trunc(n) : 0;
  return "MCBI-" + String(Math.max(0, raw)).padStart(6, "0");
}

/** Claim the next MCBI number inside the caller's transaction. */
export async function nextInvoiceNumber(tx: ArSql): Promise<string> {
  const rows = await tx`
    UPDATE public.mcubed_ar_invoice_counter
    SET next_no = next_no + 1
    WHERE id = ${MCUBED_AR_COUNTER_ID}::uuid
    RETURNING next_no - 1 AS claimed
  `;
  const claimed = rows && rows[0] ? Number(rows[0].claimed) : NaN;
  if (!Number.isFinite(claimed) || claimed < 1) {
    throw new Error("mcubed_ar_invoice_counter is missing or empty");
  }
  return formatInvoiceNumber(claimed);
}
