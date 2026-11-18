import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { CUSTOMER_LOGO_MAX_BYTES } from "../../../lib/collections/customerLogos";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import {
  clearLetterheadLogo,
  getLetterheadSettings,
  letterheadPublicJson,
  parseSenderName,
  upsertLetterheadSettings,
} from "../../../lib/collections/letterhead";
import { requireCollectionsTenant } from "../../../lib/collections/letterAuth";
import { demoJson } from "../../../lib/demo/session";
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

function senderFrom(value: unknown, fallback?: string | null): string | null {
  return parseSenderName(value) || parseSenderName(fallback);
}

/** Master Collections: GET company letterhead + sender for the selected tenant. */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const settings = await getLetterheadSettings({ tenantId: scoped.tenant.tenantId });
    return demoJson(
      { settings: letterheadPublicJson(settings) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Failed to load letterhead";
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letterhead');
  }
}

/** Master Collections: save sender name and/or company letterhead logo. */
export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const previous = await getLetterheadSettings({ tenantId: scoped.tenant.tenantId }).catch(function () {
      return null;
    });
    const contentType = String(request.headers.get("content-type") || "").toLowerCase();
    let senderName: string | null = null;
    let logoUrl: string | null | undefined = undefined;
    let keepLogo = false;
    let storedVia: "vercel-blob" | "data-url" | "https-url" | "sender-only" = "sender-only";
    let byteLength = 0;

    if (contentType.indexOf("multipart/form-data") >= 0) {
      const form = await request.formData();
      senderName = senderFrom(form.get("senderName") || form.get("sender_name") || form.get("company"), previous && previous.senderName);
      const keep = String(form.get("keepLogo") || "").toLowerCase();
      keepLogo = keep === "1" || keep === "true";
      const file = await fileFromForm(form);
      const pasted = String(form.get("logoUrl") || form.get("url") || "").trim();
      if (file) {
        if (file.bytes.length > CUSTOMER_LOGO_MAX_BYTES) {
          return NextResponse.json(
            { error: "Logo must be " + Math.round(CUSTOMER_LOGO_MAX_BYTES / 1024) + " KB or smaller." },
            { status: 400 }
          );
        }
        const prepared = await prepareUploadedLogo({
          tenantId: scoped.tenant.tenantId,
          blobKey: "letterhead",
          bytes: file.bytes,
          filename: file.filename,
          contentType: file.contentType,
        });
        logoUrl = prepared.logoUrl;
        storedVia = prepared.storedVia;
        byteLength = prepared.byteLength;
        keepLogo = false;
      } else if (pasted) {
        const prepared = prepareHttpsLogoUrl(pasted);
        logoUrl = prepared.logoUrl;
        storedVia = prepared.storedVia;
        keepLogo = false;
      } else {
        keepLogo = true;
      }
    } else {
      const body = (await request.json().catch(function () {
        return {};
      })) as Record<string, unknown>;
      senderName = senderFrom(body.senderName || body.sender_name || body.company, previous && previous.senderName);
      keepLogo = body.keepLogo === true || body.keep_logo === true;
      if (!keepLogo && (body.logoUrl || body.logo_url || body.url)) {
        const prepared = prepareHttpsLogoUrl(body.logoUrl || body.logo_url || body.url);
        logoUrl = prepared.logoUrl;
        storedVia = prepared.storedVia;
      } else if (!keepLogo && (body.logoUrl === null || body.logo_url === null)) {
        logoUrl = null;
      } else {
        keepLogo = true;
      }
    }

    if (!senderName) {
      return NextResponse.json(
        { error: "Company sender name is required (e.g. Y&B or the legal name)." },
        { status: 400 }
      );
    }

    const saved = await upsertLetterheadSettings({
      tenantId: scoped.tenant.tenantId,
      senderName: senderName,
      logoUrl: logoUrl,
      keepLogo: keepLogo,
      updatedBy: scoped.username || scoped.userId,
    });
    if (!keepLogo && previous && previous.logoUrl && previous.logoUrl !== saved.logoUrl) {
      await deleteStoredLogoBlob(previous.logoUrl);
    }
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_LETTERHEAD_SAVE,
      entityType: "collections-letterhead",
      entityId: scoped.tenant.tenantId,
      summary: "Saved collection letterhead for " + saved.senderName,
      after: {
        senderName: saved.senderName,
        hasLogo: !!saved.logoUrl,
        storedVia: storedVia,
        byteLength: byteLength,
        updatedAt: saved.updatedAt,
      },
    });
    return NextResponse.json({ ok: true, settings: letterheadPublicJson(saved) });
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Failed to save letterhead";
    if (clientErrorStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (clientErrorStatus(message) === 400 || clientErrorStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: clientErrorStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letterhead');
  }
}

/** Master Collections: remove the company letterhead logo. Sender name stays. Letters still print. */
export async function DELETE(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const previous = await getLetterheadSettings({ tenantId: scoped.tenant.tenantId });
    const saved = await clearLetterheadLogo({
      tenantId: scoped.tenant.tenantId,
      updatedBy: scoped.username || scoped.userId,
    });
    if (previous.logoUrl) {
      await deleteStoredLogoBlob(previous.logoUrl);
      const actor = auditActorFromTenant(scoped.tenant);
      await writeAuditEvent({
        request: request,
        tenantId: actor.tenantId,
        actorUserId: actor.actorUserId,
        actorUsername: actor.actorUsername,
        action: AUDIT_ACTIONS.COLLECTIONS_LETTERHEAD_DELETE,
        entityType: "collections-letterhead",
        entityId: scoped.tenant.tenantId,
        summary: "Removed collection letterhead logo for " + (saved.senderName || scoped.tenant.tenantName || "tenant"),
        before: { senderName: previous.senderName, hasLogo: true, updatedAt: previous.updatedAt },
        after: { senderName: saved.senderName, hasLogo: false, updatedAt: saved.updatedAt },
      });
    }
    return NextResponse.json({ ok: true, removed: !!previous.logoUrl, settings: letterheadPublicJson(saved) });
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Failed to remove letterhead logo";
    if (clientErrorStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (clientErrorStatus(message) === 400 || clientErrorStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: clientErrorStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letterhead');
  }
}
