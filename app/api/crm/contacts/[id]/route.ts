import { NextResponse } from "next/server";
import { canEditCrmContactDetails } from "../../../../lib/auth/crmRoles";
import { requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { isContactWriteParseError, parseContactWritePatch } from "../../../../lib/crm/contactOverrides";
import {
  ContactHygieneWriteError,
  ContactsSourceError,
  loadCrmContact,
  updateCrmContact,
} from "../../../../lib/crm/contacts";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function hygieneErrorResponse(e: unknown) {
  const msg = crmErrorText(e, "Failed to load CRM contact");
  const contactTables = e instanceof ContactsSourceError ? e.contactTables : [];
  const status = e instanceof ContactHygieneWriteError ? e.status : crmRouteStatus(msg);
  if (status === 503 || status < 500) {
    return NextResponse.json(
      { error: msg, source: { env: "CRM_DATABASE_URL", contactTables: contactTables } },
      { status: status }
    );
  }
  return internalErrorResponse(e, "crm/contacts/[id]");
}

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const id = String((params && params.id) || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Contact id is required" }, { status: 400 });
    }
    const data = await loadCrmContact(decodeURIComponent(id), {
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
    });
    if (!data) {
      return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }
    return demoJson(data);
  } catch (e: any) {
    return hygieneErrorResponse(e);
  }
}

/** PATCH hygiene on nte_contacts and/or email, phone, job title on crm_contact_overrides. */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    if (!canEditCrmContactDetails({ isMaster: gated.isMaster, role: gated.scope.role })) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const id = decodeURIComponent(String((params && params.id) || "")).trim();
    if (!id) {
      return NextResponse.json({ error: "Contact id is required" }, { status: 400 });
    }
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseContactWritePatch(body);
    if (isContactWriteParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const data = await updateCrmContact(id, parsed, {
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      actorId: gated.userId,
    });
    return demoJson(data);
  } catch (e: any) {
    return hygieneErrorResponse(e);
  }
}
