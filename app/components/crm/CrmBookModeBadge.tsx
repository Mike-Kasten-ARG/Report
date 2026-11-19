import { auth } from "../../../auth";
import { crmBookModeBadge, type CrmBookModeBadge as CrmBookModeBadgeModel } from "../../lib/auth/crmAcl";
import {
  crmPageCombinedDenied,
  crmPageSelectTenantDenied,
  PICK_ONE_COMPANY,
  resolveCrmPageContext,
} from "../../lib/crm/accountsAuth";
import { demoEnabledFromUser, overlayBookModeLabel } from "../../lib/demo/overlay";

/** Salesperson pill: Light ink is AA; `dark:` keeps the existing sky-100. */
export const CRM_SALESPERSON_BADGE_TONE = "border-sky-400/45 bg-sky-500/15 text-sky-700 dark:text-sky-100";

function toneClass(role: CrmBookModeBadgeModel["role"] | null, pending?: boolean) {
  if (pending || !role) return "border-m-border bg-m-card/70 text-m-text-muted";
  if (role === "master") return "border-m-accent/70 bg-m-accent/20 text-white";
  if (role === "manager") return "border-m-accent-2/70 bg-m-accent-2/30 text-white";
  return CRM_SALESPERSON_BADGE_TONE;
}

export function CrmBookModeBadgeView({
  role,
  label,
  title,
  pending,
}: {
  role: CrmBookModeBadgeModel["role"] | null;
  label: string;
  title?: string;
  pending?: boolean;
}) {
  return (
    <span
      data-testid="crm-book-mode"
      role="status"
      title={title || label}
      aria-label={"CRM book mode: " + label}
      className={
        "inline-flex min-h-8 shrink-0 items-center rounded-full border px-2.5 text-xs font-semibold tracking-wide " +
        toneClass(role, pending)
      }
    >
      {label}
    </span>
  );
}

export function CrmBookModeBadgeFallback() {
  return <CrmBookModeBadgeView role={null} label="Book…" pending title="Loading book mode" />;
}

/** Server badge: same resolveCrmPageContext / crm_user_salesman scope as live lists. */
export default async function CrmBookModeBadge() {
  if (await crmPageSelectTenantDenied()) {
    return <CrmBookModeBadgeView role={null} label="Select a tenant" title="Select a tenant" />;
  }
  if (await crmPageCombinedDenied()) {
    return <CrmBookModeBadgeView role={null} label={PICK_ONE_COMPANY} title={PICK_ONE_COMPANY} />;
  }
  const ctx = await resolveCrmPageContext();
  const session = await auth();
  const badge = crmBookModeBadge(ctx.scope);
  const demo = demoEnabledFromUser(session && session.user);
  return (
    <CrmBookModeBadgeView
      {...badge}
      label={demo ? overlayBookModeLabel(badge.label) : badge.label}
    />
  );
}
