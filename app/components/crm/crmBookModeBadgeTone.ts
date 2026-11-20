/**
 * CRM book-mode pill classes. Light ink must stay WCAG AA on the tinted
 * fills; `dark:` keeps the previous Dark ink.
 */
export const CRM_SALESPERSON_BADGE_TONE = "border-sky-400/45 bg-sky-500/15 text-sky-700 dark:text-sky-100";
export const CRM_MASTER_BADGE_TONE = "border-m-accent/70 bg-m-accent/20 text-m-text dark:text-white";
export const CRM_MANAGER_BADGE_TONE = "border-m-accent-2/70 bg-m-accent-2/30 text-m-text dark:text-white";
export const CRM_PENDING_BADGE_TONE = "border-m-border bg-m-card/70 text-m-text-muted";

export function crmBookModeBadgeTone(role: "master" | "manager" | "salesperson" | null, pending?: boolean) {
  if (pending || !role) return CRM_PENDING_BADGE_TONE;
  if (role === "master") return CRM_MASTER_BADGE_TONE;
  if (role === "manager") return CRM_MANAGER_BADGE_TONE;
  return CRM_SALESPERSON_BADGE_TONE;
}
