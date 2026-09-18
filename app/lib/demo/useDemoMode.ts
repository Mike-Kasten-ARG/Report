"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { demoEnabledFromUser } from "./overlay";
import { persistDemoMode } from "./persist";

export function useDemoMode() {
  const { data, status, update } = useSession();
  const user = data && data.user;
  const allowed = !!(user && user.isMaster);
  const sessionEnabled = demoEnabledFromUser(user);
  const [override, setOverride] = useState<boolean | null>(null);

  useEffect(
    function () {
      if (override == null) return;
      if (status !== "authenticated") return;
      if (sessionEnabled === override) setOverride(null);
    },
    [override, sessionEnabled, status]
  );

  async function setEnabled(next: boolean) {
    if (!allowed && status === "authenticated") return;
    persistDemoMode(next);
    setOverride(next);
    await update({
      demoMode: next,
      user: user ? { ...user, demoMode: next } : { demoMode: next },
    });
  }

  const enabled =
    override != null
      ? (status === "loading" || allowed) && override
      : sessionEnabled;

  return {
    status: status,
    allowed: allowed,
    enabled: enabled,
    setEnabled: setEnabled,
  };
}
