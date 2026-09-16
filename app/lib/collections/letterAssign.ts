import { getSql } from "../db";
import { newId } from "../askSaved/ids";
import type { CollectionLetterType } from "./letterTypes";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

export function letterAssignDbSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return (
    "TODO(backend): create public.collection_letter_assignments as the database owner (see app/lib/collections/letter-assignments.sql), then GRANT SELECT/INSERT to the app role. " +
    msg
  );
}

export async function ensureLetterAssignSchema() {
  const sql = getSql();
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.collection_letter_assignments (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL,
        company_tag text NOT NULL,
        letter_type_id text NOT NULL,
        customer_id text,
        invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
        assigned_by text,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_letter_assignments_tenant_created_idx
      ON public.collection_letter_assignments (tenant_id, created_at DESC)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(letterAssignDbSetupError(e));
    }
    throw e;
  }
}

export async function saveLetterAssignment(opts: {
  tenantId: string;
  companyTag: string;
  letterType: CollectionLetterType;
  invoiceIds: string[];
  customerId?: string | null;
  assignedBy?: string | null;
}): Promise<{ assignmentId: string }> {
  const assignmentId = newId();
  await ensureLetterAssignSchema();
  const sql = getSql();
  const customerId = String(opts.customerId || "").trim() || null;
  const assignedBy = String(opts.assignedBy || "").trim() || null;
  const invoiceJson = JSON.stringify(opts.invoiceIds || []);
  await sql`
    INSERT INTO public.collection_letter_assignments (
      id, tenant_id, company_tag, letter_type_id, customer_id, invoice_ids, assigned_by, created_at
    )
    VALUES (
      ${assignmentId}::uuid,
      ${opts.tenantId}::uuid,
      ${opts.companyTag},
      ${opts.letterType.id},
      ${customerId},
      ${invoiceJson}::jsonb,
      ${assignedBy},
      now()
    )
  `;
  return { assignmentId: assignmentId };
}
