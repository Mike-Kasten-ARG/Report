import type { Metadata } from "next";
import { auth } from "../../auth";
import CrmHomepage from "../components/crm/CrmHomepage";
import { tenantLabelFromSession } from "../lib/auth/tenantFilter";
import {
  crmHomepageActions,
  crmHomepageKpiCards,
  crmHomepageTiles,
  crmHomepageWedge,
  emptyCrmHomepageKpis,
} from "../lib/crm/homepage";
import { loadCrmHomepage } from "../lib/crm/loadHomepage";
import { canAccessCrmProduct, readAllowedProducts, readTenantProductFlags } from "../lib/crm/productAccess";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Home · Ask Mike CRM",
  description: "Ask Mike CRM command center — Ask your book, Predict, pipeline KPIs, and next actions.",
};

export default async function CrmIndexPage() {
  const session = await auth();
  const user = session && session.user;
  const tenantFlags = readTenantProductFlags(user);
  const canAccess = canAccessCrmProduct({
    isMaster: !!(user && user.isMaster),
    tenantFlags: tenantFlags,
    allowedProducts: readAllowedProducts(user),
  });
  const username = user && user.username ? String(user.username) : "";
  const tenantName = tenantLabelFromSession(user);

  let kpis = emptyCrmHomepageKpis();
  let warnings: string[] = [];
  if (canAccess) {
    const loaded = await loadCrmHomepage();
    kpis = loaded.kpis;
    warnings = loaded.warnings;
  }

  return (
    <CrmHomepage
      username={username}
      tenantName={tenantName}
      canAccess={canAccess}
      kpiCards={crmHomepageKpiCards(kpis)}
      tiles={crmHomepageTiles(kpis)}
      actions={crmHomepageActions()}
      wedge={crmHomepageWedge()}
      warnings={warnings}
    />
  );
}
