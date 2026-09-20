import type { Metadata } from "next";
import UsageByTenantReport from "../../components/admin/UsageByTenantReport";
import { requireAskMikeAdminPage } from "../../lib/auth/askMikeAdminGate";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Usage by tenant · Ask Mike Admin",
};

/**
 * Coder 4 usage reports. Shell chrome lives in app/admin/layout.tsx.
 * Gate: requireAskMikeAdminPage (do not reimplement).
 */
export default async function AdminUsagePage() {
  await requireAskMikeAdminPage();
  return <UsageByTenantReport />;
}
