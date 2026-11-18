import { NextResponse } from "next/server";
import { crmScopePayload, requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { getCrmAccount } from "../../../lib/crm/accounts";
import { crmScopeSeesAll } from "../../../lib/auth/crmRoles";
import { writeCrmAuditEvent, CRM_AUDIT_EVENT_TYPES } from "../../../lib/crm/auditWrite";
import { emitOpportunityClosedStageAudit, ignoreCrmAuditWriteError } from "../../../lib/crm/audit";
import { assertOpportunityContactOnAccount } from "../../../lib/crm/opportunityContactGuard";
import { createCrmOpportunity, listCrmOpportunities } from "../../../lib/crm/opportunities";
import {
  buildOpportunityPipeline,
  isWriteParseError,
  parseOpportunityWrite,
  requireStageChangeNextAction,
} from "../../../lib/crm/opportunityModel";
import {
  accountKeysFromParams,
  crmOpportunityHref,
  ownerFilterFromParams,
  searchQueryFromParams,
  stageQueryFromParams,
} from "../../../lib/crm/opportunityRoutes";
import { opportunityMatchesOwnerFilter } from "../../../lib/crm/ownerFilters";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";
import { attachStalePipeline } from "../../../lib/crm/stalePipelineLoad";
import {
  DEFAULT_STALE_DAYS,
  filterStaleOpportunities,
  parseStaleDays,
  parseStaleOnly,
} from "../../../lib/crm/stalePipeline";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const q = searchQueryFromParams({ q: searchParams.get("q") || "" });
    const accountKeys = accountKeysFromParams({ accountKeys: searchParams.get("accountKeys") || "" });
    const stage = stageQueryFromParams({ stage: searchParams.get("stage") || "" });
    const owner = ownerFilterFromParams(searchParams);
    const staleOnly = parseStaleOnly(searchParams.get("stale"));
    const staleDays = parseStaleDays(searchParams.get("staleDays"), DEFAULT_STALE_DAYS);
    const data = await listCrmOpportunities({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      q: q,
      accountKeys: accountKeys,
      stage: stage,
      scope: gated.scope,
    });
    const marked = await attachStalePipeline(data.opportunities, {
      tenantId: gated.tenantId,
      days: staleDays,
    });
    const owned = owner
      ? marked.filter(function (row) {
          return opportunityMatchesOwnerFilter(row, owner, gated.scope);
        })
      : marked;
    const opportunities = filterStaleOpportunities(owned, staleOnly);
    return demoJson({
      opportunities: opportunities,
      pipeline: staleOnly || owner ? buildOpportunityPipeline(opportunities) : data.pipeline,
      q: q,
      stage: stage,
      owner: owner,
      stale: staleOnly,
      staleDays: staleDays,
      tenantId: gated.tenantId,
      source: data.source,
      crmScope: crmScopePayload(gated.scope),
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM opportunities");
    const status = crmRouteStatus(msg);
    if (status === 503 || status < 500) {
      return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: status });
    }
    return internalErrorResponse(e, "crm/opportunities");
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseOpportunityWrite(body);
    if (isWriteParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    if (!parsed.name) {
      return NextResponse.json({ error: "name is required" }, { status: 400 });
    }
    if (!crmScopeSeesAll(gated.scope)) {
      const nteCustomerId = String(parsed.nteCustomerId || "").trim();
      if (!nteCustomerId) {
        return NextResponse.json({ error: "Account is required for your book" }, { status: 400 });
      }
      const account = await getCrmAccount({
        tenantId: gated.tenantId,
        companyTag: gated.companyTag,
        nteCustomerId: nteCustomerId,
        scope: gated.scope,
      });
      if (!account) {
        return NextResponse.json({ error: "Account not in your book" }, { status: 404 });
      }
    }
    const gate = requireStageChangeNextAction({
      from: "",
      to: parsed.stage,
      nextAction: parsed.nextAction,
      nextActionDue: parsed.nextActionDue,
    });
    if (gate) {
      return NextResponse.json({ error: gate }, { status: 400 });
    }
    const contactErr = await assertOpportunityContactOnAccount({
      tenantId: gated.tenantId,
      contactId: parsed.contactId,
      nteCustomerId: parsed.nteCustomerId,
    });
    if (contactErr) {
      return NextResponse.json({ error: contactErr.error }, { status: contactErr.status });
    }
    const data = await createCrmOpportunity({
      tenantId: gated.tenantId,
      write: parsed,
      scope: gated.scope,
      actorId: gated.userId,
      actorLabel: gated.username,
    });
    await ignoreCrmAuditWriteError("create-as-Won", async function () {
      await writeCrmAuditEvent({
        tenantId: gated.tenantId,
        actorId: gated.userId,
        actorLabel: gated.username,
        eventType: CRM_AUDIT_EVENT_TYPES.opportunityCreated,
        entityType: "opportunity",
        entityId: data.opportunity.id,
        entityHref: crmOpportunityHref(data.opportunity.id),
        summary: "Created opportunity " + data.opportunity.name,
        metadata: {
          stage: data.opportunity.stage,
          amount: data.opportunity.amount,
          owner: data.opportunity.owner,
          nteCustomerId: data.opportunity.nteCustomerId,
        },
      });
      await emitOpportunityClosedStageAudit({
        tenantId: gated.tenantId,
        actorId: gated.userId,
        actorLabel: gated.username,
        previousStage: "",
        opportunity: data.opportunity,
      });
    });
    return NextResponse.json(
      { opportunity: data.opportunity, quotes: data.quotes, tenantId: gated.tenantId, source: data.source },
      { status: 201 }
    );
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to create CRM opportunity");
    const status = crmRouteStatus(msg);
    if (status === 503 || status < 500) {
      return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: status });
    }
    return internalErrorResponse(e, "crm/opportunities");
  }
}
