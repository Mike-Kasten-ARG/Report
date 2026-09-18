"use client";

import { useSession } from "next-auth/react";
import { demoEnabledFromUser } from "./overlay";
import { persistDemoMode } from "./persist";

export function useDemoMode() {
  const { data, status, update } = useSession();
  const user = data && data.user;
  const allowed = !!(user && user.isMaster);
  const enabled = demoEnabledFromUser(user);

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
