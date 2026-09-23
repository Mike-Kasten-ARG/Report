"use client";

import { useSession } from "next-auth/react";
import { canToggleDemoMode, isForcedDemoUser } from "./forceFlag";
import { useDemoModeHint } from "./DemoModeHint";
import { persistDemoMode, readRawClientDemoValue } from "./persist";
import { resolveClientDemoMode } from "./sessionFlag";

export function useDemoMode() {
  const { data, status, update } = useSession();
  const hint = useDemoModeHint();
  const user = data && data.user;
  const forced = isForcedDemoUser(user);
  const allowed = canToggleDemoMode(user);
  const pending = status === "loading";
  const stored = typeof document !== "undefined" ? readRawClientDemoValue() : undefined;
  const enabled = resolveClientDemoMode({
    isMaster: !!(user && user.isMaster),
    forceDemo: forced,
    sessionDemoMode: !!(user && user.demoMode),
    hint: hint,
    cookieValue: stored,
    pending: pending && !user,
  });

  async function setEnabled(next: boolean) {
    if (!allowed || forced) return;
    persistDemoMode(next);
    await update({
      demoMode: next,
      user: user ? { ...user, demoMode: next } : { demoMode: next },
    });
  }

  return {
    status: status,
    allowed: allowed,
    forced: forced,
    locked: forced,
    enabled: enabled,
    setEnabled: setEnabled,
  };
}
