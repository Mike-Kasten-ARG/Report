import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../lib/auth/sessionTenant";
import { crmAccountsTenantId } from "../../../lib/crm/accountsAuth";
import { isContactCreateParseError, parseContactCreate } from "../../../lib/crm/contactCreate";
import {
  ContactHygieneWriteError,
  ContactsSourceError,
  createCrmContact,
  loadCrmContacts,
} from "../../../lib/crm/contacts";
import { parseContactFilters } from "../../../lib/crm/contactsSource";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function sourceErrorResponse(e: unknown, fallback: string) {
  const msg = e && (e as Error).message ? String((e as Error).message) : fallback;
  const missing =
    /CRM_DATABASE_URL is not set|public\.nte_contacts was not found on CRM_DATABASE_URL|is missing a name column/i.test(
      msg
    );
  const contactTables = e instanceof ContactsSourceError ? e.contactTables : [];
  const status = e instanceof ContactHygieneWriteError ? e.status : missing ? 503 : 500;
  return NextResponse.json(
    { error: msg, source: { env: "CRM_DATABASE_URL", contactTables: contactTables } },
    { status: status }
  );
}

export async function GET(request: Request) {
  try {
    const gated = await requireMasterSession();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const data = await loadCrmContacts(parseContactFilters(searchParams));
    return NextResponse.json(data);
  } catch (e: any) {
    return sourceErrorResponse(e, "Failed to load CRM contacts");
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireMasterSession();
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseContactCreate(body);
    if (isContactCreateParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    let tenantId = "";
    try {
      tenantId = await crmAccountsTenantId();
    } catch {
      tenantId = "";
    }
    const data = await createCrmContact({
      write: parsed,
      tenantId: tenantId,
      actorId: gated.userId,
      actorLabel: gated.username,
    });
    return NextResponse.json(data, { status: 201 });
  } catch (e: any) {
    return sourceErrorResponse(e, "Failed to create CRM contact");
  }
}
