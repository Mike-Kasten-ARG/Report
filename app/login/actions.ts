"use server";

import { signIn } from "../../auth";

function errMessage(err: unknown) {
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message?: string }).message || "");
  }
  return "";
}

function isNextRedirect(err: unknown) {
  if (!err || typeof err !== "object") return false;
  const digest = "digest" in err ? String((err as { digest?: string }).digest || "") : "";
  return digest.indexOf("NEXT_REDIRECT") === 0;
}

export async function loginAction(username: string, password: string) {
  const user = String(username || "").trim();
  const pass = String(password || "");
  if (!user || !pass) return { ok: false as const, error: "required" };
  try {
    await signIn("credentials", {
      username: user,
      password: pass,
      redirectTo: "/login/continue",
    });
    return { ok: true as const };
  } catch (err: unknown) {
    if (isNextRedirect(err)) throw err;
    const msg = errMessage(err);
    const type = err && typeof err === "object" && "type" in err ? String((err as { type?: string }).type || "") : "";
    if (msg.indexOf("NO_MEMBERSHIPS") >= 0 || type.indexOf("NO_MEMBERSHIPS") >= 0) {
      return { ok: false as const, error: "NO_MEMBERSHIPS" };
    }
    if (msg.indexOf("AUTH_DB") >= 0) {
      return { ok: false as const, error: "AUTH_DB" };
    }
    if (msg.indexOf("AUTH_MAP") >= 0) {
      return { ok: false as const, error: "AUTH_MAP" };
    }
    if (type === "CredentialsSignin" || msg.indexOf("CredentialsSignin") >= 0) {
      return { ok: false as const, error: "invalid" };
    }
    console.error("[auth] loginAction failed", type, msg);
    return { ok: false as const, error: "failed" };
  }
}
