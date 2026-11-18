/**
 * Per-user color scheme. Requires a tenant-scoped session (same gate as
 * Workspace → Audit Trail). Preference is stored by user_id, not tenant_id.
 */
import { NextResponse } from "next/server";
import { requireApiSessionUser } from "../../../lib/auth/sessionTenant";
import { canAccessTab } from "../../../lib/nav/tabs";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";
import {
  COLOR_SCHEMES,
  getColorScheme,
  loadUserThemeId,
  normalizeThemeId,
  saveUserThemeId,
  THEME_SETUP_PUBLIC,
  THEME_COOKIE,
} from "../../../lib/theme";
import { publicDbSetupMessage } from "../../../lib/http/curatedRouteError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function themeCookie(response: NextResponse, themeId: string) {
  response.cookies.set(THEME_COOKIE, themeId, {
    path: "/",
    maxAge: COOKIE_MAX_AGE,
    sameSite: "lax",
  });
  return response;
}

function schemesPayload() {
  const out: { id: string; name: string }[] = [];
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    out.push({ id: COLOR_SCHEMES[i].id, name: COLOR_SCHEMES[i].name });
  }
  return out;
}

function themeAllowed(scoped: {
  tenant: { isMaster: boolean; allowedTabs: string[] | null } | null;
  isMaster: boolean;
}) {
  if (!scoped.tenant) return scoped.isMaster;
  return canAccessTab(
    { isMaster: scoped.tenant.isMaster, allowedTabs: scoped.tenant.allowedTabs },
    "settings"
  );
}

export async function GET() {
  const scoped = await requireApiSessionUser();
  if (!scoped.ok) return scoped.response;
  if (!themeAllowed(scoped)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const stored = await loadUserThemeId(scoped.userId);
    const response = NextResponse.json({
      themeId: stored,
      schemes: schemesPayload(),
      persisted: stored != null,
    });
    if (stored) return themeCookie(response, stored);
    return response;
  } catch (e: any) {
    return NextResponse.json({
      themeId: null,
      schemes: schemesPayload(),
      persisted: false,
      dbError: publicDbSetupMessage(e, "settings/theme", THEME_SETUP_PUBLIC),
    });
  }
}

export async function PUT(request: Request) {
  const scoped = await requireApiSessionUser();
  if (!scoped.ok) return scoped.response;
  if (!themeAllowed(scoped)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { themeId?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const next = normalizeThemeId(body && body.themeId);
  const scheme = getColorScheme(next);

  let prev: string | null = null;
  try {
    prev = await loadUserThemeId(scoped.userId);
    await saveUserThemeId(scoped.userId, next);
  } catch (e: any) {
    const response = NextResponse.json({
      themeId: next,
      name: scheme.name,
      dbError: publicDbSetupMessage(e, "settings/theme", THEME_SETUP_PUBLIC),
    });
    return themeCookie(response, next);
  }

  if (prev !== next && scoped.tenant) {
    await writeAuditEvent({
      tenantId: scoped.tenant.tenantId,
      actorUserId: scoped.tenant.userId,
      actorUsername: scoped.tenant.username,
      action: AUDIT_ACTIONS.WORKSPACE_THEME_CHANGE,
      entityType: "user_theme",
      entityId: scoped.tenant.userId,
      summary: "Changed workspace theme to " + scheme.name,
      before: { themeId: prev },
      after: { themeId: next, name: scheme.name },
    });
  }
  const response = NextResponse.json({ themeId: next, name: scheme.name });
  return themeCookie(response, next);
}
