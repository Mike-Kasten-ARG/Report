import type { ReactNode } from "react";
import { requireMasterPage } from "../lib/auth/requireMasterPage";

export const dynamic = "force-dynamic";

/**
 * Stream D pages until Coder 1 ships ServiceShell + requireProductPage("service").
 * Product is masterOnly; swap this call for requireProductPage("service") in the merge.
 * SERVICE_D_FIXTURE_PREVIEW=1 skips the DB-backed live gate for local fixture screenshots.
 */
export default async function ServiceLayout({ children }: { children: ReactNode }) {
  if (process.env.SERVICE_D_FIXTURE_PREVIEW !== "1") {
    await requireMasterPage();
  }
  return <>{children}</>;
}
