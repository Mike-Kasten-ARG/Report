import { NextResponse } from "next/server";
import { crmScopePayload, requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { getCrmAccount } from "../../../../lib/crm/accounts";
import { crmScopeSeesAll } from "../../../../lib/auth/crmRoles";
import { crmAuditClosedStageEvent, writeCrmAuditEvent } from "../../../../lib/crm/audit";
import {
  assertOpportunityContactOnAccount,
  nextOpportunityContactCheck,
} from "../../../../lib/crm/opportunityContactGuard";
import { getCrmOpportunity, updateCrmOpportunity } from "../../../../lib/crm/opportunities";
import {
  isWriteParseError,
  opportunityPatchFields,
  parseOpportunityWrite,
  requireStageChangeNextAction,
} from "../../../../lib/crm/opportunityModel";
import { crmOpportunityHref } from "../../../../lib/crm/opportunityRoutes";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const opportunityId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!opportunityId) {
      return NextResponse.json({ error: "opportunityId is required" }, { status: 400 });
    }
    const data = await getCrmOpportunity({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      opportunityId: opportunityId,
      scope: gated.scope,
    });
    if (!data) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    }
    return demoJson({
      opportunity: data.opportunity,
      quotes: data.quotes,
      tenantId: gated.tenantId,
      source: data.source,
      crmScope: crmScopePayload(gated.scope),
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM opportunity");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/opportunities/id');
  }
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const opportunityId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!opportunityId) {
      return NextResponse.json({ error: "opportunityId is required" }, { status: 400 });
    }
    const body = await request.json().catch(function () {
      return null;
    });
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    }
    const parsed = parseOpportunityWrite(body, { requireName: false });
    if (isWriteParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const fields = opportunityPatchFields(body as Record<string, unknown>);
    if (!fields.length) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }
    const existing = await getCrmOpportunity({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      opportunityId: opportunityId,
      scope: gated.scope,
    });
    if (!existing) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    }
    if (fields.indexOf("stage") >= 0) {
      const nextAction = parsed.nextAction || (existing.opportunity ? existing.opportunity.nextAction : "");
      const nextActionDue =
        parsed.nextActionDue || (existing.opportunity ? existing.opportunity.nextActionDue : "");
      const gate = requireStageChangeNextAction({
        from: existing.opportunity ? existing.opportunity.stage : "",
        to: parsed.stage,
        nextAction: nextAction,
        nextActionDue: nextActionDue,
      });
      if (gate) {
        return NextResponse.json({ error: gate }, { status: 400 });
      }
      if (nextAction && fields.indexOf("nextAction") < 0) fields.push("nextAction");
      if (nextActionDue && fields.indexOf("nextActionDue") < 0) fields.push("nextActionDue");
      parsed.nextAction = nextAction;
      parsed.nextActionDue = nextActionDue;
    }
    if (fields.indexOf("nteCustomerId") >= 0 && !crmScopeSeesAll(gated.scope)) {
      const nextCustomerId = String(parsed.nteCustomerId || "").trim();
      if (!nextCustomerId) {
        return NextResponse.json({ error: "Account is required for your book" }, { status: 400 });
      }
      const account = await getCrmAccount({
        tenantId: gated.tenantId,
        companyTag: gated.companyTag,
        nteCustomerId: nextCustomerId,
        scope: gated.scope,
      });
      if (!account) {
        return NextResponse.json({ error: "Account not in your book" }, { status: 404 });
      }
    }
    const contactCheck = nextOpportunityContactCheck({
      fields: fields,
      parsedContactId: parsed.contactId,
      parsedAccountId: parsed.nteCustomerId,
      existingContactId: existing.opportunity ? existing.opportunity.contactId : "",
      existingAccountId: existing.opportunity ? existing.opportunity.nteCustomerId : "",
    });
    if (contactCheck) {
      const contactErr = await assertOpportunityContactOnAccount({
        tenantId: gated.tenantId,
        contactId: contactCheck.contactId,
        nteCustomerId: contactCheck.nteCustomerId,
      });
      if (contactErr) {
        return NextResponse.json({ error: contactErr.error }, { status: contactErr.status });
      }
    }
    const previousStage = existing.opportunity ? existing.opportunity.stage : "";
    const data = await updateCrmOpportunity({
      tenantId: gated.tenantId,
      opportunityId: opportunityId,
      patch: parsed,
      fields: fields,
      scope: gated.scope,
    });
    if (!data) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    }
    const closed = crmAuditClosedStageEvent(previousStage, data.opportunity.stage);
    if (closed) {
      await writeCrmAuditEvent({
        tenantId: gated.tenantId,
        actorId: gated.userId,
        actorLabel: gated.username,
        eventType: closed.eventType,
        entityType: "opportunity",
        entityId: data.opportunity.id,
        entityHref: crmOpportunityHref(data.opportunity.id),
        summary: closed.summaryPrefix + (data.opportunity.name || data.opportunity.id),
        metadata: {
          stage: data.opportunity.stage,
          previousStage: previousStage,
          amount: data.opportunity.amount,
          lostReason: data.opportunity.lostReason,
        },
      });
    }
    return demoJson({
      opportunity: data.opportunity,
      quotes: data.quotes,
      tenantId: gated.tenantId,
      source: data.source,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to update CRM opportunity");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/opportunities/id');
  }
}
