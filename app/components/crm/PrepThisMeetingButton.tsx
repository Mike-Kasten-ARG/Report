"use client";

import { CRM_PREP_MEETING_CHIP_LABEL } from "../../lib/crm/meetingBrief";
import { openCrmMeetingPrep } from "../../lib/crm/meetingPrepOpen";

export default function PrepThisMeetingButton({
  accountId,
  accountName,
  opportunityName,
  followUpAt,
  salesman,
  label,
  className,
}: {
  accountId: string;
  accountName?: string;
  opportunityName?: string;
  followUpAt?: string;
  salesman?: string;
  label?: string;
  className?: string;
}) {
  const id = String(accountId || "").trim();
  if (!id) return null;
  return (
    <button
      type="button"
      data-crm-meeting-prep="true"
      onClick={function () {
        openCrmMeetingPrep({
          accountId: id,
          accountName: accountName,
          opportunityName: opportunityName,
          followUpAt: followUpAt,
          salesman: salesman,
        });
      }}
      className={className || "ui-btn px-4"}
      title="60-second meeting Brief"
    >
      {label || CRM_PREP_MEETING_CHIP_LABEL}
    </button>
  );
}
