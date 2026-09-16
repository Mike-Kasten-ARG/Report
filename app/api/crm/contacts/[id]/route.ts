import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../../lib/auth/sessionTenant";
import {
  isContactHygieneParseError,
  parseContactHygienePatch,
} from "../../../../lib/crm/contactHygiene";
import {
  ContactHygieneWriteError,
  ContactsSourceError,
  loadCrmContact,
  updateCrmContactHygiene,
} from "../../../../lib/crm/contacts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function hygieneErrorResponse(e: unknown) {
  const msg = e && (e as Error).message ? String((e as Error).message) : "Failed to load CRM contact";
  const missing =
    /CRM_DATABASE_URL is not set|public\.nte_contacts was not found on CRM_DATABASE_URL|is missing contact_type|is missing is_primary_email|is missing dont_send_mass_mail/i.test(
      msg
    );
  const contactTables = e instanceof ContactsSourceError ? e.contactTables : [];
  const status =
    e instanceof ContactHygieneWriteError ? e.status : missing ? 503 : 500;
  return NextResponse.json(
    { error: msg, source: { env: "CRM_DATABASE_URL", contactTables: contactTables } },
    { status: status }
  );
}

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  try {
    const gated = await requireMasterSession();
    if (!gated.ok) return gated.response;
    const id = String((params && params.id) || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Contact id is required" }, { status: 400 });
    }
    const data = await loadCrmContact(decodeURIComponent(id));
    if (!data) {
      return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (e: any) {
    return hygieneErrorResponse(e);
  }
}

/** Master: PATCH contactType, isPrimaryEmail, dontSendMassMail on public.nte_contacts. */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const gated = await requireMasterSession();
    if (!gated.ok) return gated.response;
    const id = decodeURIComponent(String((params && params.id) || "")).trim();
    if (!id) {
      return NextResponse.json({ error: "Contact id is required" }, { status: 400 });
    }
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseContactHygienePatch(body);
    if (isContactHygieneParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const data = await updateCrmContactHygiene(id, parsed);
    return NextResponse.json(data);
  } catch (e: any) {
    return hygieneErrorResponse(e);
  }
}
