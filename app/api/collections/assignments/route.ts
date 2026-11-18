import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { requireCollectionsTenant } from "../../../lib/collections/letterAuth";
import {
  humanCollectorError,
  parseAssignBody,
  parseOwnerFilter,
} from "../../../lib/collections/assignment";
import { assignCollector, listAssignments, loadCollectorRoster } from "../../../lib/collections/assignmentStore";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const owner = parseOwnerFilter(searchParams.get("owner"));
    const [assignments, roster] = await Promise.all([
      listAssignments(scoped.tenant.tenantId),
      loadCollectorRoster({ tenantId: scoped.tenant.tenantId, currentUsername: scoped.username }),
    ]);
    const filtered = owner
      ? assignments.filter(function (row) {
          return owner === "unassigned" ? false : row.owner.toLowerCase() === owner;
        })
      : assignments;
    return demoJson({
      field: "owner",
      assignments: filtered,
      roster: roster,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to load collector assignments";
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: humanCollectorError(msg) }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: humanCollectorError(msg) }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/assignments');
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const parsed = parseAssignBody(body);
    const saved = await assignCollector({
      tenantId: scoped.tenant.tenantId,
      customerKey: parsed.customerKey,
      customerName: parsed.customerName,
      owner: parsed.owner,
      unassign: parsed.unassign,
      reason: parsed.reason,
      actorLabel: scoped.username,
      actorUserId: scoped.userId,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_COLLECTOR_ASSIGN,
      entityType: "collection_assignment",
      entityId: parsed.customerKey,
      summary: parsed.unassign
        ? "Unassigned collector from " + parsed.customerName
        : "Assigned " + parsed.customerName + " to " + parsed.owner,
      after: saved || { customerKey: parsed.customerKey, owner: null },
    }).catch(function () {
      return null;
    });
    return demoJson({
      ok: true,
      field: "owner",
      assignment: saved,
      owner: saved ? saved.owner : null,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to assign collector";
    if (/required|Customer is required/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: humanCollectorError(msg) }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: humanCollectorError(msg) }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/assignments');
  }
}
