import type { Metadata } from "next";
import { requireMasterPage } from "../../lib/auth/requireMasterPage";
import UsageByTenantReport from "../../components/admin/UsageByTenantReport";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Usage by tenant · Admin",
};

/**
 * Temporary Admin path until Coder 1's Admin shell lands.
 * Import the report (not this page) into the shell:
 *   import UsageByTenantReport from "../components/admin/UsageByTenantReport";
 */
export default async function AdminUsagePage() {
  await requireMasterPage();
  return <UsageByTenantReport />;
}
