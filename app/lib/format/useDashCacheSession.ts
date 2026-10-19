"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { SIGN_OUT_PATH } from "../auth/signOutCookies";
import { clearStoredDemoMode } from "../demo/persist";
import { bindDashCacheSession, clearAllDashCache, dashCacheSessionStamp } from "./dashCache";

/** Bind Brief/CRM/360 session cache to the signed-in user + tenant + tabs. */
export function useDashCacheSession() {
  const { data, status } = useSession();
  const user = data && data.user;
  const tabs = user && Array.isArray(user.allowedTabs) ? user.allowedTabs.join(",") : "";

  useEffect(
    function () {
      if (status === "unauthenticated") {
        bindDashCacheSession("");
        return;
      }
      if (status !== "authenticated" || !user) return;
      bindDashCacheSession(dashCacheSessionStamp(user));
    },
    [
      status,
      user && user.userId,
      user && user.username,
      user && user.tenantId,
      user && user.tenantSelection,
      user && user.isMaster,
      tabs,
    ]
  );
}

/** Hard-navigate to the logout route so SessionProvider cannot refetch a rolling JWT. */
export function signOutAndClearDash(_callbackUrl = "/login") {
  clearAllDashCache();
  clearStoredDemoMode();
  if (typeof window !== "undefined") {
    window.location.replace(SIGN_OUT_PATH);
  }
}
