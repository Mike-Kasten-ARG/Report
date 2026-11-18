import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import {
  CUSTOMER_LOGO_MAX_BYTES,
  customerLogoPublicJson,
  deleteCustomerLogo,
  getCustomerLogo,
  parseCustomerLogoId,
  upsertCustomerLogo,
} from "../../../lib/collections/customerLogos";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../lib/collections/letterAuth";
import { deleteStoredLogoBlob, prepareHttpsLogoUrl, prepareUploadedLogo } from "../../../lib/collections/logoUpload";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientErrorStatus(message: string): number {
  if (collectionsSetupHttpStatus(message) === 503) return 503;
  if (/not found/i.test(message)) return 404;
  if (/required|must be|Choose|Paste|Select a tenant/i.test(message)) return 400;
  return 500;
}

function customerIdFrom(searchParams: URLSearchParams, body?: Record<string, unknown> | null): string | null {
  if (body) {
    const fromBody = parseCustomerLogoId(body.customerId || body.customer_id || body.customer);
    if (fromBody) return fromBody;
  }
  return parseCustomerLogoId(searchParams.get("customerId") || searchParams.get("customer"));
}

async function fileFromForm(form: FormData): Promise<{ bytes: Buffer; filename: string; contentType: string } | null> {
  const file = form.get("file") || form.get("logo") || form.get("image");
  if (!file || typeof file === "string") return null;
  const blob = file as File;
  const buf = Buffer.from(await blob.arrayBuffer());
  if (!buf.length) return null;
  return {
    bytes: buf,
    filename: String(blob.name || "logo"),
    contentType: String(blob.type || ""),
  };
}

/** Master Collections: GET current letterhead logo for a customer. */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const customerId = customerIdFrom(searchParams);
    if (!customerId) {
      return NextResponse.json({ error: "Customer # is required." }, { status: 400 });
    }
    const row = await getCustomerLogo({ tenantId: scoped.tenant.tenantId, customerId: customerId });
    return NextResponse.json(
      {
        customerId: customerId,
        logo: row ? customerLogoPublicJson(row) : null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Failed to load logo";
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/customer-logos');
  }
}

/** Master Collections: upload/replace PNG or JPEG, or save an https image URL. */
export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const contentType = String(request.headers.get("content-type") || "").toLowerCase();
    let customerId: string | null = null;
    let prepared;
    if (contentType.indexOf("multipart/form-data") >= 0) {
      const form = await request.formData();
      customerId = parseCustomerLogoId(form.get("customerId") || form.get("customer_id") || form.get("customer"));
      if (!customerId) {
        return NextResponse.json({ error: "Customer # is required." }, { status: 400 });
      }
      const file = await fileFromForm(form);
      const pasted = String(form.get("logoUrl") || form.get("url") || "").trim();
      if (file) {
        if (file.bytes.length > CUSTOMER_LOGO_MAX_BYTES) {
          return NextResponse.json(
            { error: "Logo must be " + Math.round(CUSTOMER_LOGO_MAX_BYTES / 1024) + " KB or smaller." },
            { status: 400 }
          );
        }
        prepared = await prepareUploadedLogo({
          tenantId: scoped.tenant.tenantId,
          customerId: customerId,
          bytes: file.bytes,
          filename: file.filename,
          contentType: file.contentType,
        });
      } else if (pasted) {
        prepared = prepareHttpsLogoUrl(pasted);
      } else {
        return NextResponse.json({ error: "Choose a PNG or JPEG logo." }, { status: 400 });
      }
    } else {
      const body = (await request.json().catch(function () {
        return {};
      })) as Record<string, unknown>;
      customerId = customerIdFrom(new URL(request.url).searchParams, body);
      if (!customerId) {
        return NextResponse.json({ error: "Customer # is required." }, { status: 400 });
      }
      prepared = prepareHttpsLogoUrl(body.logoUrl || body.logo_url || body.url);
    }
    const previous = await getCustomerLogo({ tenantId: scoped.tenant.tenantId, customerId: customerId }).catch(
      function () {
        return null;
      }
    );
    const saved = await upsertCustomerLogo({
      tenantId: scoped.tenant.tenantId,
      customerId: customerId,
      logoUrl: prepared.logoUrl,
      updatedBy: scoped.username || scoped.userId,
    });
    if (previous && previous.logoUrl && previous.logoUrl !== prepared.logoUrl) {
      await deleteStoredLogoBlob(previous.logoUrl);
    }
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_CUSTOMER_LOGO_SAVE,
      entityType: "collections-customer-logo",
      entityId: customerId,
      summary: "Saved collection letter logo for customer " + customerId,
      after: {
        customerId: customerId,
        storedVia: prepared.storedVia,
        byteLength: prepared.byteLength,
        updatedAt: saved.updatedAt,
      },
    });
    return NextResponse.json({ ok: true, logo: customerLogoPublicJson(saved) });
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Failed to save logo";
    if (clientErrorStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (clientErrorStatus(message) === 400 || clientErrorStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: clientErrorStatus(message) });
    }
    return internalErrorResponse(e, 'collections/customer-logos');
  }
}

/** Master Collections: remove the letterhead logo. Letters still print. */
export async function DELETE(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    let customerId = customerIdFrom(searchParams);
    if (!customerId) {
      const body = (await request.json().catch(function () {
        return {};
      })) as Record<string, unknown>;
      customerId = parseCustomerLogoId(body.customerId || body.customer_id || body.customer);
    }
    if (!customerId) {
      return NextResponse.json({ error: "Customer # is required." }, { status: 400 });
    }
    const removed = await deleteCustomerLogo({ tenantId: scoped.tenant.tenantId, customerId: customerId });
    if (removed) {
      await deleteStoredLogoBlob(removed.logoUrl);
      const actor = auditActorFromTenant(scoped.tenant);
      await writeAuditEvent({
        request: request,
        tenantId: actor.tenantId,
        actorUserId: actor.actorUserId,
        actorUsername: actor.actorUsername,
        action: AUDIT_ACTIONS.COLLECTIONS_CUSTOMER_LOGO_DELETE,
        entityType: "collections-customer-logo",
        entityId: customerId,
        summary: "Removed collection letter logo for customer " + customerId,
        before: { customerId: customerId, updatedAt: removed.updatedAt },
      });
    }
    return NextResponse.json({ ok: true, removed: !!removed, customerId: customerId });
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Failed to remove logo";
    if (clientErrorStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (clientErrorStatus(message) === 400 || clientErrorStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: clientErrorStatus(message) });
    }
    return internalErrorResponse(e, 'collections/customer-logos');
  }
}
