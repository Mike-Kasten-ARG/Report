import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { isContactCreateParseError, parseContactCreate } from "../../../lib/crm/contactCreate";
import {
  ContactHygieneWriteError,
  ContactsSourceError,
  createCrmContact,
  loadCrmContacts,
} from "../../../lib/crm/contacts";
import { parseContactFilters } from "../../../lib/crm/contactsSource";
import { demoJson } from "../../../lib/demo/session";
import { crmHttpResponse } from "../../../lib/crm/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function sourceErrorResponse(e: unknown, fallback: string) {
  const contactTables = e instanceof ContactsSourceError ? e.contactTables : [];
  if (e instanceof ContactHygieneWriteError) {
    return NextResponse.json(
      { error: e.message, source: { env: "CRM_DATABASE_URL", contactTables: contactTables } },
      { status: e.status }
    );
  }
  return crmHttpResponse(e, "crm/contacts", {
    fallback: fallback,
    extra: { source: { env: "CRM_DATABASE_URL", contactTables: contactTables } },
  });
}

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const data = await loadCrmContacts({
      ...parseContactFilters(searchParams),
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      scope: gated.scope,
    });
    return demoJson(data);
  } catch (e: any) {
    return sourceErrorResponse(e, "Failed to load CRM contacts");
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseContactCreate(body);
    if (isContactCreateParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const data = await createCrmContact({
      write: parsed,
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      actorId: gated.userId,
      actorLabel: gated.username,
    });
    return NextResponse.json(data, { status: 201 });
  } catch (e: any) {
    return sourceErrorResponse(e, "Failed to create CRM contact");
  }
}
