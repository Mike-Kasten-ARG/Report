"use client";

import { useSession } from "next-auth/react";
import { useDemoModeHint } from "./DemoModeHint";
import { persistDemoMode, readRawClientDemoValue } from "./persist";
import { resolveClientDemoMode } from "./sessionFlag";

export function useDemoMode() {
  const { data, status, update } = useSession();
  const hint = useDemoModeHint();
  const user = data && data.user;
  const allowed = !!(user && user.isMaster);
  const pending = status === "loading";
  const stored = typeof document !== "undefined" ? readRawClientDemoValue() : undefined;
  const enabled = resolveClientDemoMode({
    isMaster: allowed,
    sessionDemoMode: !!(user && user.demoMode),
    hint: hint,
    cookieValue: stored,
    pending: pending && !user,
  });

  async function setEnabled(next: boolean) {
    if (!allowed) return;
    persistDemoMode(next);
    await update({
      demoMode: next,
      user: user ? { ...user, demoMode: next } : { demoMode: next },
    });
  }

  return {
    status: status,
    allowed: allowed,
    enabled: enabled,
    setEnabled: setEnabled,
  };
}
