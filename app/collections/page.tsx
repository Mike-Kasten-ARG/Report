import type { Metadata } from "next";
import { auth } from "../../auth";
import CollectionsHomepage from "../components/collections/CollectionsHomepage";
import { tenantLabelFromSession } from "../lib/auth/tenantFilter";
import { demoEnabledFromUser, overlayTenantLabel } from "../lib/demo/overlay";
import {
  collectionsHomepageActions,
  collectionsHomepageKpiCards,
  collectionsHomepageTiles,
  emptyCollectionsHomepageKpis,
} from "../lib/collections/homepage";
import { loadCollectionsHomepage } from "../lib/collections/loadHomepage";
import {
  canAccessCollectionsProduct,
  readAllowedProducts,
  readTenantProductFlags,
} from "../lib/collections/productAccess";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Home · Ask Mike Collections",
  description: "Ask Mike Collections command center — aging KPIs, launch cards, and next actions.",
};

export default async function CollectionsIndexPage() {
  const session = await auth();
  const user = session && session.user;
  const tenantFlags = readTenantProductFlags(user);
  const canAccess = canAccessCollectionsProduct({
    isMaster: !!(user && user.isMaster),
    tenantFlags: tenantFlags,
    allowedProducts: readAllowedProducts(user),
  });
  const username = user && user.username ? String(user.username) : "";
  const realTenantName = tenantLabelFromSession(user);
  const tenantName = overlayTenantLabel(demoEnabledFromUser(user), realTenantName);

  let kpis = emptyCollectionsHomepageKpis();
  let warnings: string[] = [];
  if (canAccess) {
    const loaded = await loadCollectionsHomepage();
    kpis = loaded.kpis;
    warnings = loaded.warnings;
  }

  return (
    <CollectionsHomepage
      username={username}
      tenantName={tenantName}
      realTenantName={realTenantName}
      canAccess={canAccess}
      kpiCards={collectionsHomepageKpiCards(kpis)}
      tiles={collectionsHomepageTiles(kpis)}
      actions={collectionsHomepageActions()}
      warnings={warnings}
    />
  );
}
