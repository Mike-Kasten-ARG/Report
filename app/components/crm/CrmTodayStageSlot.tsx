"use client";

import Link from "next/link";
import { crmOpportunityHref } from "../../lib/crm/opportunityRoutes";

/**
 * Web Designer slot — do not polish the stage picker here (Coder 5 integrator).
 * Mount Lead/Quote/Won/Lost on this slot. Persist with:
 *   patchOpportunityNextAction(opportunityId, { stage, nextAction, nextActionAt })
 * from app/lib/crm/fieldPathClient.ts.
 */
export type CrmTodayStageSlotProps = {
  opportunityId: string;
  stage?: string;
  nextAction?: string;
};

export default function CrmTodayStageSlot({ opportunityId, stage, nextAction }: CrmTodayStageSlotProps) {
  if (!opportunityId) return null;
  return (
    <div
      data-crm-slot="today-stage"
      data-opportunity-id={opportunityId}
      data-stage={stage || ""}
      data-next-action={nextAction || ""}
    >
      <Link
        href={crmOpportunityHref(opportunityId)}
        className="ui-btn inline-flex min-h-11 items-center justify-center px-3 text-sm"
      >
        {stage || "Stage"}
      </Link>
    </div>
  );
}
