/**
 * Letter assignment shape aging can attach later.
 * Coder 3 owns templates + POST assign/PDF (reminder | past-due | final-notice).
 * Aging returns letterAssignment: null until that join is wired.
 */

export const COLLECTION_LETTER_TEMPLATE_CODES = ["reminder", "past-due", "final-notice"] as const;

export type CollectionLetterTemplateCode = (typeof COLLECTION_LETTER_TEMPLATE_CODES)[number] | string;

/** Latest assignment touching an invoice (slim view for aging/letters lists). */
export type CollectionLetterAssignment = {
  id: string;
  letterTypeId: CollectionLetterTemplateCode;
  customerId: string | null;
  assignedBy: string | null;
  assignedAt: string;
};

export function parseLetterTemplateCode(raw: string | null | undefined): string | null {
  const value = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[_/]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (!value) return null;
  if (value === "notice-1") return "reminder";
  if (value === "notice-2") return "past-due";
  if (value === "final") return "final-notice";
  if (value.length > 40) return value.slice(0, 40);
  return value;
}

export function assignmentFromRow(raw: Record<string, unknown>): CollectionLetterAssignment {
  return {
    id: String(raw.id || "").trim(),
    letterTypeId: String(raw.letter_type_id || raw.template_code || "").trim() || "reminder",
    customerId: String(raw.customer_id || raw.customer_key || "").trim() || null,
    assignedBy: raw.assigned_by ? String(raw.assigned_by).trim() : null,
    assignedAt: String(raw.created_at || raw.assigned_at || "").trim(),
  };
}
