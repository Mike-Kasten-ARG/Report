"use client";

import { useSession } from "next-auth/react";
import { useDemoModeHint } from "./DemoModeHint";
import { demoEnabledFromUser } from "./overlay";
import { persistDemoMode, readClientDemoMode } from "./persist";

export function useDemoMode() {
  const { data, status, update } = useSession();
  const hint = useDemoModeHint();
  const user = data && data.user;
  const allowed = !!(user && user.isMaster);
  const sessionEnabled = demoEnabledFromUser(user);
  const pending = status === "loading";
  const enabled = sessionEnabled || (pending && (hint || readClientDemoMode()));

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
