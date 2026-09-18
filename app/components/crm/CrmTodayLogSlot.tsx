"use client";

import Link from "next/link";
import { CRM_ACTIVITY_HREF } from "../../lib/crm/nav";
import type { CrmFieldActivityType } from "../../lib/crm/fieldPath";

/**
 * Web Designer slot — do not polish the <10s log here (Coder 5 integrator).
 * Mount the phone log in this slot. Persist with:
 *   logFieldActivity({ accountId, opportunityId, type: "call"|"email"|"note", body, followUpAt })
 * from app/lib/crm/fieldPathClient.ts (sends follow_up_at on Coder 4 activity APIs).
 */
export type CrmTodayLogSlotProps = {
  accountId?: string;
  accountName?: string;
  opportunityId?: string;
  opportunityName?: string;
  followUpAt?: string;
  type?: CrmFieldActivityType;
};

export default function CrmTodayLogSlot({
  accountId,
  opportunityId,
  followUpAt,
  type,
}: CrmTodayLogSlotProps) {
  const params = new URLSearchParams();
  if (accountId) {
    params.set("entityType", "account");
    params.set("entityId", accountId);
    params.set("nteCustomerId", accountId);
  }
  if (opportunityId) params.set("entityId", opportunityId);
  const href = params.toString() ? CRM_ACTIVITY_HREF + "?" + params.toString() : CRM_ACTIVITY_HREF;

  return (
    <div
      data-crm-slot="today-quick-log"
      data-account-id={accountId || ""}
      data-opportunity-id={opportunityId || ""}
      data-follow-up-at={followUpAt || ""}
      data-type={type || "call"}
    >
      <Link href={href} className="ui-btn inline-flex min-h-11 items-center justify-center px-3 text-sm">
        Activity
      </Link>
    </div>
  );
}
