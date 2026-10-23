"use client";

import PrepThisMeetingButton from "./PrepThisMeetingButton";
import CrmFieldQuickActions from "./CrmFieldQuickActions";
import CrmTodayStageSlot from "./CrmTodayStageSlot";
import CrmTodayCompleteSlot from "./CrmTodayCompleteSlot";
import CrmVisitOutcomeSlot from "./CrmVisitOutcomeSlot";
import CrmVoiceNoteSlot from "./CrmVoiceNoteSlot";
import type { CrmFieldActivityType, CrmFieldFollowUp } from "../../lib/crm/fieldPath";
import { CRM_FIELD_ACTION_CLASS } from "../../lib/crm/fieldSales";
import {
  formatTodayDueLabel,
  todayCardSecondaryId,
  todayKindChip,
  todaySalespersonLabels,
} from "../../lib/crm/todayPresentation";

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-white">{value || "—"}</dd>
    </div>
  );
}

export default function CrmTodaySalespersonCard({
  row,
  overdue,
  date,
  logType,
  showPrep,
  showStage,
  kindExtra,
  onChanged,
}: {
  row: CrmFieldFollowUp;
  overdue?: boolean;
  date?: string;
  logType?: CrmFieldActivityType;
  showPrep?: boolean;
  showStage?: boolean;
  kindExtra?: string;
  onChanged?: () => void;
}) {
  const dueValue = row.dueStamp || row.dueAt || row.followUpAt;
  const labels = todaySalespersonLabels({
    ...row,
    followUpAt: dueValue,
    dueAt: dueValue,
  });
  const dueLabel = labels.dueLabel || formatTodayDueLabel(dueValue);
  const secondary = todayCardSecondaryId(row);
  const type = logType || (row.kind === "email" || row.kind === "note" ? row.kind : "call");

  return (
    <li
      className={"ui-card min-w-0 overflow-hidden px-4 py-3.5 " + (row.completed ? "opacity-60" : "")}
      data-follow-up-id={row.id}
      data-account-id={row.accountId || ""}
      data-opportunity-id={row.opportunityId || ""}
      data-activity-id={row.activityId || ""}
      data-contact-id={row.contactId || ""}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-m-accent">
            {todayKindChip(row)}
            {row.stage ? " · " + row.stage : ""}
            {kindExtra ? " · " + kindExtra : ""}
          </p>
          <p className="mt-1 text-base font-semibold text-white">{labels.title}</p>
          {secondary && secondary !== labels.customer ? (
            <p className="mt-0.5 text-xs text-m-text-muted">#{secondary}</p>
          ) : null}
        </div>
        <p className={"shrink-0 text-xs font-medium tabular-nums " + (overdue ? "text-amber-200" : "text-white")}>
          {dueLabel}
        </p>
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="Customer" value={labels.customer} />
        <Field label="Contact" value={labels.contact} />
        <Field label="Phone" value={labels.phone} />
        <Field label="Related opportunity" value={labels.opportunity} />
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Reason for follow-up</dt>
          <dd className="mt-0.5 text-sm leading-relaxed text-white">{labels.reason || "—"}</dd>
        </div>
        <Field label="Due" value={dueLabel} />
      </dl>

      <div className="mt-3">
        <CrmFieldQuickActions
          phone={labels.phone || row.phone}
          accountId={row.accountId}
          accountName={labels.customer || row.accountName}
          opportunityId={row.opportunityId}
          opportunityName={labels.opportunity || row.opportunityName}
          activityId={row.activityId}
          nextAction={labels.reason || row.nextAction}
          followUpAt={row.followUpAt || date}
          logType={type}
          openHref={row.href}
          onChanged={onChanged}
          extra={
            <>
              {showPrep ? (
                <PrepThisMeetingButton
                  accountId={row.accountId}
                  accountName={labels.customer || row.accountName}
                  opportunityName={labels.opportunity || row.opportunityName}
                  followUpAt={row.followUpAt || date}
                  label="Prep"
                  className={"ui-btn " + CRM_FIELD_ACTION_CLASS}
                />
              ) : null}
              <CrmVoiceNoteSlot
                accountId={row.accountId}
                accountName={labels.customer || row.accountName}
                opportunityId={row.opportunityId}
                opportunityName={labels.opportunity || row.opportunityName}
                onLogged={onChanged}
              />
              <CrmVisitOutcomeSlot
                accountId={row.accountId}
                accountName={labels.customer || row.accountName}
                opportunityId={row.opportunityId}
                opportunityName={labels.opportunity || row.opportunityName}
                activityId={row.activityId}
                nextAction={labels.reason || row.nextAction}
                onLogged={onChanged}
              />
              <CrmTodayCompleteSlot
                accountId={row.accountId}
                accountName={labels.customer || row.accountName}
                opportunityId={row.opportunityId}
                opportunityName={labels.opportunity || row.opportunityName}
                activityId={row.activityId}
                nextAction={labels.reason || row.nextAction}
                onChanged={onChanged}
              />
            </>
          }
        />
      </div>
      {showStage && row.opportunityId ? (
        <div className="mt-2">
          <CrmTodayStageSlot
            opportunityId={row.opportunityId}
            stage={row.stage}
            nextAction={row.nextAction}
            nextActionAt={row.followUpAt || date}
            onChanged={onChanged}
          />
        </div>
      ) : null}
    </li>
  );
}
