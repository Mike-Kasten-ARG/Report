"use server";

/**
 * Server actions for CRM #2 follow-ups. Same parent + tenant checks as the APIs.
 * Coder 4 can call these from Account/Opp forms. Do not import from "use client"
 * except as a server action. Hard rule: no commission fields or copy.
 */

import { requireCrmActivityApi } from "./activityAuth";
import {
  createCrmFollowUp,
  crmFollowUpHttpStatus,
  listCrmFollowUps,
  listCrmTodayFollowUps,
  loadCrmFollowUpOpportunity,
  requireCrmFollowUpAccount,
} from "./activitiesMvp";
import { crmFollowUpCompleteHttpStatus, parseCrmFollowUpCompleteWrite } from "./followUpComplete";
import { applyCrmFollowUpWrite } from "./followUpCompleteStore";
import { crmFollowUpActionError } from "./httpError";
import { demoPayload } from "../demo/session";

function fail(error: unknown, fallback: string) {
  const failed = crmFollowUpActionError(error, fallback, crmFollowUpHttpStatus);
  return { ok: false as const, error: failed.error, status: failed.status };
}

function failComplete(error: unknown, fallback: string) {
  const failed = crmFollowUpActionError(error, fallback, function () {
    return crmFollowUpCompleteHttpStatus(error);
  });
  return { ok: false as const, error: failed.error, status: failed.status };
}

async function gate() {
  const gated = await requireCrmActivityApi();
  if (!gated.ok) {
    const status = gated.response.status || 401;
    let error = status === 403 ? "Forbidden" : status === 400 ? "Pick one company" : "Unauthorized";
    try {
      const body = await gated.response.clone().json();
      if (body && body.error) error = String(body.error);
    } catch {
      /* keep status fallback */
    }
    return { ok: false as const, error: error, status: status };
  }
  return gated;
}

export async function listAccountFollowUpsAction(accountCustNum: string, opts?: { limit?: number }) {
  const gated = await gate();
  if (!gated.ok) return gated;
  try {
    const id = await requireCrmFollowUpAccount({
      tenantId: gated.tenantId,
      accountCustNum: accountCustNum,
      scope: gated.scope,
    });
    const activities = await listCrmFollowUps({
      tenantId: gated.tenantId,
      accountCustNum: id,
      limit: opts && opts.limit,
      scope: gated.scope,
    });
    return demoPayload({ ok: true as const, activities: activities, accountCustNum: id, tenantId: gated.tenantId });
  } catch (error) {
    return fail(error, "Failed to load account activities");
  }
}

export async function createAccountFollowUpAction(
  accountCustNum: string,
  input: { type?: unknown; body: unknown; followUpAt?: unknown; opportunityId?: unknown }
) {
  const gated = await gate();
  if (!gated.ok) return gated;
  try {
    const activity = await createCrmFollowUp({
      tenantId: gated.tenantId,
      createdBy: gated.username,
      accountCustNum: accountCustNum,
      opportunityId: input && input.opportunityId,
      type: input && input.type,
      body: input && input.body,
      followUpAt: input && input.followUpAt,
      scope: gated.scope,
    });
    return demoPayload({ ok: true as const, activity: activity, tenantId: gated.tenantId });
  } catch (error) {
    return fail(error, "Failed to create account activity");
  }
}

export async function listOpportunityFollowUpsAction(opportunityId: string, opts?: { limit?: number }) {
  const gated = await gate();
  if (!gated.ok) return gated;
  try {
    const parent = await loadCrmFollowUpOpportunity({
      tenantId: gated.tenantId,
      opportunityId: opportunityId,
      scope: gated.scope,
    });
    const activities = await listCrmFollowUps({
      tenantId: gated.tenantId,
      opportunityId: parent.opportunityId,
      accountCustNum: parent.accountCustNum || undefined,
      limit: opts && opts.limit,
      scope: gated.scope,
    });
    return demoPayload({
      ok: true as const,
      activities: activities,
      opportunityId: parent.opportunityId,
      accountCustNum: parent.accountCustNum,
      tenantId: gated.tenantId,
    });
  } catch (error) {
    return fail(error, "Failed to load opportunity activities");
  }
}

export async function createOpportunityFollowUpAction(
  opportunityId: string,
  input: { type?: unknown; body: unknown; followUpAt?: unknown; accountCustNum?: unknown }
) {
  const gated = await gate();
  if (!gated.ok) return gated;
  try {
    const parent = await loadCrmFollowUpOpportunity({
      tenantId: gated.tenantId,
      opportunityId: opportunityId,
      scope: gated.scope,
    });
    const bodyAccount = String((input && input.accountCustNum) || "").trim();
    if (bodyAccount && parent.accountCustNum && bodyAccount !== parent.accountCustNum) {
      return { ok: false as const, error: "opportunity does not belong to this account", status: 400 };
    }
    if (!parent.accountCustNum) {
      return { ok: false as const, error: "opportunity has no account", status: 400 };
    }
    const activity = await createCrmFollowUp({
      tenantId: gated.tenantId,
      createdBy: gated.username,
      accountCustNum: parent.accountCustNum,
      opportunityId: parent.opportunityId,
      type: input && input.type,
      body: input && input.body,
      followUpAt: input && input.followUpAt,
      scope: gated.scope,
    });
    return demoPayload({ ok: true as const, activity: activity, tenantId: gated.tenantId });
  } catch (error) {
    return fail(error, "Failed to create opportunity activity");
  }
}

export async function completeCrmFollowUpAction(input: unknown) {
  const gated = await gate();
  if (!gated.ok) return gated;
  try {
    const parsed = parseCrmFollowUpCompleteWrite(input);
    if ("error" in parsed) return { ok: false as const, error: parsed.error, status: 400 };
    const result = await applyCrmFollowUpWrite({
      tenantId: gated.tenantId,
      actorId: gated.userId,
      actorLabel: gated.username,
      scope: gated.scope,
      write: parsed,
    });
    return demoPayload({ ok: true as const, ...result, tenantId: gated.tenantId });
  } catch (error) {
    return failComplete(error, "Failed to complete CRM follow-up");
  }
}

export async function listCrmTodayFollowUpsAction(opts?: { asOf?: string | null; due?: unknown; limit?: number }) {
  const gated = await gate();
  if (!gated.ok) return gated;
  try {
    const data = await listCrmTodayFollowUps({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      asOf: opts && opts.asOf,
      due: opts && opts.due,
      limit: opts && opts.limit,
      scope: gated.scope,
    });
    return demoPayload({ ok: true as const, ...data, tenantId: gated.tenantId });
  } catch (error) {
    return fail(error, "Failed to load CRM today follow-ups");
  }
}
