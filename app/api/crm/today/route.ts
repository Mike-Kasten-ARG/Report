import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../lib/crm/activityAuth";
import { crmFollowUpHttpStatus, listCrmTodayFollowUps } from "../../../lib/crm/activitiesMvp";
import { todayItemTitle, type CrmTodayItem } from "../../../lib/crm/activitiesMvpModel";
import { crmErrorText } from "../../../lib/crm/schemaErrors";
import { demoJson } from "../../../lib/demo/session";
import { todayFollowUpReason, todaySalespersonLabels } from "../../../lib/crm/todayPresentation";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function todayItemJson(row: CrmTodayItem) {
  const labels = todaySalespersonLabels(row);
  const reason = todayFollowUpReason(row);
  const title = labels.title || todayItemTitle(row);
  return {
    ...row,
    title: title,
    name: labels.opportunity || row.name || title,
    accountId: row.accountId,
    account_id: row.accountId || row.account_id,
    account_cust_num: row.accountCustNum,
    accountName: labels.customer,
    account_name: labels.customer,
    opportunity_id: row.opportunityId,
    opportunityName: labels.opportunity,
    opportunity_name: labels.opportunity,
    contactId: row.contactId || row.contact_id || "",
    contact_id: row.contactId || row.contact_id || "",
    contactName: labels.contact,
    contact_name: labels.contact,
    phone: labels.phone,
    phoneNumber: labels.phone,
    phone_number: labels.phone,
    activityId: row.activityId || "",
    activity_id: row.activityId || "",
    nextAction: row.nextAction || row.next_action || reason,
    next_action: row.nextAction || row.next_action || reason,
    follow_up_at: row.followUpAt,
    dueAt: row.followUpAt,
    due_at: row.followUpAt,
    stage: row.stage || "",
    opp_stage: row.stage || "",
  };
}

function todayListJson(rows: CrmTodayItem[]) {
  const out: ReturnType<typeof todayItemJson>[] = [];
  for (let i = 0; i < rows.length; i++) out.push(todayItemJson(rows[i]));
  return out;
}

/** CRM #2 — follow-ups by America/New_York day: overdue / due today / upcoming. */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const data = await listCrmTodayFollowUps({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      asOf: searchParams.get("date") || searchParams.get("asOf") || searchParams.get("as_of"),
      due: searchParams.get("due") || searchParams.get("bucket"),
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 100,
      scope: gated.scope,
    });
    return demoJson(
      {
        date: data.asOf,
        asOf: data.asOf,
        timezone: data.timezone,
        due: data.due,
        followUps: todayListJson(data.followUps),
        follow_ups: todayListJson(data.followUps),
        overdue: todayListJson(data.overdue),
        dueToday: todayListJson(data.dueToday),
        upcoming: todayListJson(data.upcoming),
        tenantId: gated.tenantId,
        source: {
          env: "CRM_DATABASE_URL",
          tables: ["public.crm_activities", "public.crm_opportunities"],
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM today follow-ups");
    {
      const __status = crmFollowUpHttpStatus(msg);
      if (__status === 503 || __status < 500) {
        return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" } }, { status: __status });
      }
      return internalErrorResponse(e, "crm/today");
    }
  }
}
