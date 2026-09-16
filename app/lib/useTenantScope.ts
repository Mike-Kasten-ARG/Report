"use client";

import { useSession } from "next-auth/react";
import { selectedTenantId } from "./auth/tenantFilter";

/** Session tenant UUID. Include in dashboard fetch deps so data reloads on switch. */
export function useSelectedTenantId() {
  const { data } = useSession();
  return selectedTenantId(data && data.user);
}
