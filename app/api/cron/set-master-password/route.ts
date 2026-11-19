import { NextResponse } from "next/server";
import { getSql } from "../../../lib/db";
import { hashPassword } from "../../../lib/auth/passwords";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function cronAuthorized(request: Request) {
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  return header === "Bearer " + secret;
}

export async function POST(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const password = String((body as { password?: string }).password || "");
    if (!password) {
      return NextResponse.json({ error: "password is required" }, { status: 400 });
    }
    const hash = await hashPassword(password);
    const sql = getSql();
    const rows = await sql`
      UPDATE public.users
      SET password_hash = ${hash},
          active = TRUE
      WHERE LOWER(TRIM(username)) = 'master'
      RETURNING username, active, is_master
    `;
    if (!rows || !rows.length) {
      return NextResponse.json({ ok: false, error: "no master row updated" }, { status: 404 });
    }
    const row = rows[0] as { username?: string; active?: unknown; is_master?: unknown };
    await writeAuditEvent({
      request: request,
      tenantId: null,
      actorUserId: null,
      actorUsername: "cron",
      action: AUDIT_ACTIONS.USER_MASTER_PASSWORD_RESET,
      entityType: "user",
      entityId: "master",
      summary: "CRON_SECRET reset password for seeded master user",
      after: { username: row.username, passwordChanged: true },
    });
    return NextResponse.json({
      ok: true,
      username: row.username,
      active: row.active,
      isMaster: row.is_master,
    });
  } catch (e: any) {
    return internalErrorResponse(e, "cron/set-master-password");
  }
}
