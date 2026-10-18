"use server";

import { cookies, headers } from "next/headers";
import { signIn } from "../../auth";
import { expireSignedOutMarkerInStore } from "../lib/auth/signOutCookies";
import { probeLogin } from "../lib/auth/users";

function clearSignedOutMarker() {
  try {
    const host = headers().get("host");
    expireSignedOutMarkerInStore(cookies(), host);
  } catch {
    /* ignore */
  }
}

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
  if (!user || !pass) return { ok: false as const, error: "required", detail: "" };
  try {
    const probe = await probeLogin(user, pass);
    if (probe.error) {
      if (probe.error === "not_found") {
        const detail = "public.users has " + String(probe.count) + " row(s).";
        return { ok: false as const, error: "not_found", detail: detail };
      }
      if (probe.error === "inactive") {
        return { ok: false as const, error: "inactive", detail: "" };
      }
      if (probe.error === "bad_password") {
        return { ok: false as const, error: "bad_password", detail: "" };
      }
      return { ok: false as const, error: probe.error, detail: "" };
    }
    clearSignedOutMarker();
    await signIn("credentials", {
      username: user,
      password: pass,
      redirectTo: "/login/continue",
    });
    return { ok: true as const, error: "", detail: "" };
  } catch (err: unknown) {
    if (isNextRedirect(err)) throw err;
    const msg = errMessage(err);
    const type = err && typeof err === "object" && "type" in err ? String((err as { type?: string }).type || "") : "";
    if (msg.indexOf("NO_MEMBERSHIPS") >= 0 || type.indexOf("NO_MEMBERSHIPS") >= 0) {
      return { ok: false as const, error: "NO_MEMBERSHIPS", detail: "" };
    }
    if (msg.indexOf("AUTH_DB") >= 0) {
      return { ok: false as const, error: "AUTH_DB", detail: msg };
    }
    if (msg.indexOf("AUTH_MAP") >= 0) {
      return { ok: false as const, error: "AUTH_MAP", detail: "" };
    }
    if (msg.indexOf("AUTH_CRYPT") >= 0) {
      return { ok: false as const, error: "AUTH_CRYPT", detail: msg };
    }
    if (msg.indexOf("AUTH_SALESMAN_SCOPE") >= 0) {
      return { ok: false as const, error: "AUTH_SALESMAN_SCOPE", detail: msg };
    }
    if (type === "CredentialsSignin" || msg.indexOf("CredentialsSignin") >= 0) {
      return { ok: false as const, error: "invalid", detail: "" };
    }
    console.error("[auth] loginAction failed", type, msg);
    return { ok: false as const, error: "failed", detail: msg };
  }
}
