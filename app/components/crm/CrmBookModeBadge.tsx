import { auth } from "../../../auth";
import { crmBookModeBadge, type CrmBookModeBadge as CrmBookModeBadgeModel } from "../../lib/auth/crmAcl";
import {
  crmPageCombinedDenied,
  crmPageSelectTenantDenied,
  PICK_ONE_COMPANY,
  resolveCrmPageContext,
} from "../../lib/crm/accountsAuth";
import { demoEnabledFromUser, overlayBookModeLabel } from "../../lib/demo/overlay";
import { crmBookModeBadgeTone } from "./crmBookModeBadgeTone";

export {
  CRM_MASTER_BADGE_TONE,
  CRM_MANAGER_BADGE_TONE,
  CRM_PENDING_BADGE_TONE,
  CRM_SALESPERSON_BADGE_TONE,
  crmBookModeBadgeTone,
} from "./crmBookModeBadgeTone";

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
        crmBookModeBadgeTone(role, pending)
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
  const user = session && session.user;
  const badge = crmBookModeBadge(ctx.scope, { isMaster: !!(user && user.isMaster) });
  const demo = demoEnabledFromUser(user);
  return (
    <CrmBookModeBadgeView
      {...badge}
      label={demo ? overlayBookModeLabel(badge.label) : badge.label}
    />
  );
}
