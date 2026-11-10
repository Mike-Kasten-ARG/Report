import type { ReactNode } from "react";
import { requireMcubedArAdminPage } from "../../lib/mcubedAr";

export const dynamic = "force-dynamic";

/**
 * Nested AR gate. Parent `/admin` layout only checks isMaster, so a Master in
 * Demo Mode would otherwise reach these routes. `requireMcubedArAdminPage`
 * is isMaster && !forceDemo && !demoMode.
 */
export default async function AdminArLayout({ children }: { children: ReactNode }) {
  await requireMcubedArAdminPage();
  return children;
}
