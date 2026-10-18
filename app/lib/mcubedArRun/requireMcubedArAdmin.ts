// TODO(PR A): replace with app/lib/mcubedAr/
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  ASK_MIKE_ADMIN_DENIED_HREF,
  ASK_MIKE_ADMIN_LOGIN_HREF,
} from "../auth/askMikeAdmin";
import { requireMasterAdmin } from "../auth/sessionTenant";
import { DEMO_COOKIE } from "../demo/persist";
import { isForcedDemoUser } from "../demo/forceFlag";
import { resolveSessionDemoMode } from "../demo/sessionFlag";

export type McubedArAdmin = {
  userId: string;
  username: string;
};

export type McubedArAccessUser = {
  userId?: unknown;
  username?: unknown;
  name?: unknown;
  isMaster?: unknown;
  is_master?: unknown;
  forceDemo?: unknown;
  force_demo?: unknown;
  demoMode?: unknown;
};

type AuthSession = { user?: McubedArAccessUser } | null;
type AuthReader = () => Promise<AuthSession>;

let authReaderForTests: AuthReader | null = null;
let demoCookieForTests: string | null | undefined = undefined;

export function setMcubedArAuthForTests(reader: AuthReader | null) {
  authReaderForTests = reader;
}

export function setMcubedArDemoCookieForTests(value: string | null | undefined) {
  demoCookieForTests = value;
}

function readDemoCookieRaw(): string | null | undefined {
  if (demoCookieForTests !== undefined) return demoCookieForTests;
  try {
    const raw = cookies().get(DEMO_COOKIE)?.value;
    return raw == null ? null : String(raw);
  } catch {
    return null;
  }
}

async function readSession(): Promise<AuthSession> {
  if (authReaderForTests) return authReaderForTests();
  const { auth } = await import("../../../auth");
  return (await auth()) as AuthSession;
}

export function canAccessMcubedArAdmin(
  user: McubedArAccessUser | null | undefined,
  cookieValue?: string | null
): boolean {
  if (!user) return false;
  const isMaster = !!(user.isMaster || user.is_master);
  if (!isMaster) return false;
  if (
    isForcedDemoUser({
      forceDemo: !!user.forceDemo,
      force_demo: !!user.force_demo,
      username: user.username == null ? "" : String(user.username),
      name: user.name == null ? "" : String(user.name),
    })
  ) {
    return false;
  }
  const resolved = resolveSessionDemoMode({
    isMaster: true,
    forceDemo: !!(user.forceDemo || user.force_demo),
    tokenDemoMode: user.demoMode,
    cookieValue: cookieValue,
  });
  return !resolved.demoMode;
}

function forbidden() {
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

export async function requireMcubedArAdmin(): Promise<
  { ok: true; userId: string; username: string } | { ok: false; response: NextResponse }
> {
  if (authReaderForTests) {
    const session = await readSession();
    const user = session && session.user;
    if (!user || !(user.userId || user.username)) {
      return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    if (!canAccessMcubedArAdmin(user, readDemoCookieRaw())) {
      return { ok: false, response: forbidden() };
    }
    return {
      ok: true,
      userId: String(user.userId || ""),
      username: String(user.username || ""),
    };
  }
  const gated = await requireMasterAdmin();
  if (!gated.ok) return gated;
  const session = await readSession();
  const user = (session && session.user) || {
    userId: gated.userId,
    username: gated.username,
    isMaster: true,
    forceDemo: gated.tenant ? !!gated.tenant.forceDemo : false,
  };
  if (!canAccessMcubedArAdmin(user, readDemoCookieRaw())) {
    return { ok: false, response: forbidden() };
  }
  return { ok: true, userId: gated.userId, username: gated.username };
}

export async function requireMcubedArAdminPage() {
  const session = await readSession();
  const user = session && session.user;
  if (!user || !(user.userId || user.username)) {
    redirect(ASK_MIKE_ADMIN_LOGIN_HREF);
  }
  if (!canAccessMcubedArAdmin(user, readDemoCookieRaw())) {
    redirect(ASK_MIKE_ADMIN_DENIED_HREF);
  }
}
