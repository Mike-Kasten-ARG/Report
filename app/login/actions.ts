"use server";

import { cookies } from "next/headers";
import { signIn } from "../../auth";
import { isAuthRedirectError, LOGIN_FAILED_MESSAGE } from "../lib/auth/loginFailure";
import { expireSignedOutMarkerInStore } from "../lib/auth/signOutCookies";
import { probeLogin } from "../lib/auth/users";

function clearSignedOutMarker() {
  try {
    expireSignedOutMarkerInStore(cookies());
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

function failedLogin() {
  return { ok: false as const, error: LOGIN_FAILED_MESSAGE };
}

export async function loginAction(username: string, password: string) {
  const user = String(username || "").trim();
  const pass = String(password || "");
  if (!user || !pass) {
    console.error("[auth] loginAction failed", "required");
    return failedLogin();
  }
  try {
    const probe = await probeLogin(user, pass);
    if (probe.error) {
      console.error("[auth] loginAction failed", probe.error);
      return failedLogin();
    }
    clearSignedOutMarker();
    await signIn("credentials", {
      username: user,
      password: pass,
      redirectTo: "/login/continue",
    });
    return { ok: true as const, error: "", detail: "" };
  } catch (err: unknown) {
    if (isAuthRedirectError(err)) throw err;
    const msg = errMessage(err);
    const type = err && typeof err === "object" && "type" in err ? String((err as { type?: string }).type || "") : "";
    console.error("[auth] loginAction failed", type, msg);
    return failedLogin();
  }
}
