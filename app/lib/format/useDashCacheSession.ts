"use client";

import { useEffect } from "react";
import { signOut, useSession } from "next-auth/react";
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
    [status, user && user.userId, user && user.username, user && user.tenantId, user && user.isMaster, tabs]
  );
}

export function signOutAndClearDash(callbackUrl = "/login") {
  clearAllDashCache();
  return signOut({ callbackUrl: callbackUrl });
}
