"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import type { CrmFieldActivityType } from "../../lib/crm/fieldPath";
import {
  CRM_FIELD_ACTION_CLASS,
  CRM_FIELD_ACTION_GRID_CLASS,
  CRM_FIELD_QUICK_ACTIONS_SLOT,
  crmTelHref,
} from "../../lib/crm/fieldSales";
import CrmTodayLogSlot from "./CrmTodayLogSlot";
import CrmTodayRescheduleSlot from "./CrmTodayRescheduleSlot";

/**
 * Field-sales Call / Log / Reschedule / Open.
 * Phone grid is two columns; desktop stays a compact wrap row.
 */
export default function CrmFieldQuickActions({
  phone,
  accountId,
  accountName,
  opportunityId,
  opportunityName,
  activityId,
  nextAction,
  followUpAt,
  logType,
  openHref,
  openLabel,
  extra,
  onChanged,
}: {
  phone?: string;
  accountId?: string;
  accountName?: string;
  opportunityId?: string;
  opportunityName?: string;
  activityId?: string;
  nextAction?: string;
  followUpAt?: string;
  logType?: CrmFieldActivityType;
  openHref: string;
  openLabel?: string;
  extra?: ReactNode;
  onChanged?: () => void;
}) {
  const callHref = crmTelHref(phone);
  const type = logType === "email" || logType === "note" || logType === "call" ? logType : "call";

  return (
    <div data-crm-slot={CRM_FIELD_QUICK_ACTIONS_SLOT} className={CRM_FIELD_ACTION_GRID_CLASS}>
      {callHref ? (
        <a href={callHref} className={"ui-btn-primary " + CRM_FIELD_ACTION_CLASS}>
          Call
        </a>
      ) : (
        <span className={"ui-btn cursor-not-allowed opacity-50 " + CRM_FIELD_ACTION_CLASS}>Call</span>
      )}
      <CrmTodayLogSlot
        stretch
        accountId={accountId}
        accountName={accountName}
        opportunityId={opportunityId}
        opportunityName={opportunityName}
        followUpAt={followUpAt}
        type={type}
        onLogged={onChanged}
      />
      <CrmTodayRescheduleSlot
        stretch
        accountId={accountId}
        accountName={accountName}
        opportunityId={opportunityId}
        opportunityName={opportunityName}
        activityId={activityId}
        nextAction={nextAction}
        followUpAt={followUpAt}
        onChanged={onChanged}
      />
      {openHref ? (
        <Link href={openHref} className={"ui-btn " + CRM_FIELD_ACTION_CLASS}>
          {openLabel || "Open"}
        </Link>
      ) : (
        <span className={"ui-btn cursor-not-allowed opacity-50 " + CRM_FIELD_ACTION_CLASS}>
          {openLabel || "Open"}
        </span>
      )}
      {extra}
    </div>
  );
}
