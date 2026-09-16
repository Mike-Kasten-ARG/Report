/**
 * Per-user color scheme. Requires a tenant-scoped session (same gate as
 * Workspace → Audit Trail). Preference is stored by user_id, not tenant_id.
 */
import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";
import {
  COLOR_SCHEMES,
  getColorScheme,
  loadUserThemeId,
  normalizeThemeId,
  saveUserThemeId,
  themeDbSetupError,
  THEME_COOKIE,
} from "../../../lib/theme";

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

export async function GET() {
  const scoped = await requireApiSessionTab("settings");
  if (!scoped.ok) return scoped.response;

  try {
    const stored = await loadUserThemeId(scoped.tenant.userId);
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
      dbError: themeDbSetupError(e),
    });
  }
}

export async function PUT(request: Request) {
  const scoped = await requireApiSessionTab("settings");
  if (!scoped.ok) return scoped.response;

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
    prev = await loadUserThemeId(scoped.tenant.userId);
    await saveUserThemeId(scoped.tenant.userId, next);
  } catch (e: any) {
    const response = NextResponse.json({
      themeId: next,
      name: scheme.name,
      dbError: themeDbSetupError(e),
    });
    return themeCookie(response, next);
  }

  if (prev !== next) {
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
