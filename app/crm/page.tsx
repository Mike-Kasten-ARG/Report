import type { Metadata } from "next";
import { auth } from "../../auth";
import CrmHomepage from "../components/crm/CrmHomepage";
import { tenantLabelFromSession } from "../lib/auth/tenantFilter";
import { demoEnabledFromUser, overlayTenantLabel } from "../lib/demo/overlay";
import { demoPayload } from "../lib/demo/session";
import {
  crmHomepageActions,
  crmHomepageKpiCards,
  crmHomepageTiles,
  crmHomepageWedge,
  emptyCrmHomepageKpis,
} from "../lib/crm/homepage";
import { canViewCrmManagerExceptions } from "../lib/auth/crmRoles";
import { resolveCrmPageContext } from "../lib/crm/accountsAuth";
import { loadCrmInactivityExceptionsSafe } from "../lib/crm/inactivityExceptions";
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
  const tenantName = overlayTenantLabel(demoEnabledFromUser(user), tenantLabelFromSession(user));

  let kpis = emptyCrmHomepageKpis();
  let warnings: string[] = [];
  let showManagerExceptions = false;
  let exceptions = null;
  let exceptionsError = "";
  if (canAccess) {
    const [loaded, ctx] = await Promise.all([loadCrmHomepage(), resolveCrmPageContext()]);
    kpis = loaded.kpis;
    warnings = loaded.warnings;
    showManagerExceptions = canViewCrmManagerExceptions(ctx.scope);
    if (showManagerExceptions) {
      const extras = await loadCrmInactivityExceptionsSafe(ctx.tenantId);
      exceptions = await demoPayload(extras.data);
      exceptionsError = extras.error;
    }
  }

  return (
    <CrmHomepage
      username={username}
      tenantName={tenantName}
      canAccess={canAccess}
      kpiCards={crmHomepageKpiCards(kpis)}
      tiles={crmHomepageTiles(kpis, { showCoaching: showManagerExceptions })}
      actions={crmHomepageActions({ showCoaching: showManagerExceptions })}
      wedge={crmHomepageWedge()}
      warnings={warnings}
      showManagerExceptions={showManagerExceptions}
      exceptions={exceptions}
      exceptionsError={exceptionsError}
      asOf={exceptions && exceptions.asOf ? exceptions.asOf : new Date().toISOString().slice(0, 10)}
    />
  );
}
