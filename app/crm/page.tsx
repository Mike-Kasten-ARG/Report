import type { Metadata } from "next";
import { auth } from "../../auth";
import CrmHomepage from "../components/crm/CrmHomepage";
import { tenantLabelFromSession } from "../lib/auth/tenantFilter";
import { demoEnabledFromUser, overlayTenantLabel } from "../lib/demo/overlay";
import { demoPayload } from "../lib/demo/session";
import { buildCrmSalesHome, type CrmSalesHome } from "../lib/crm/home";
import { crmHomepageWedge } from "../lib/crm/homepage";
import { canViewCrmManagerExceptions } from "../lib/auth/crmRoles";
import CrmPageAccessNotice from "../components/crm/CrmPageAccessNotice";
import { crmPageDenied, resolveCrmPageContext } from "../lib/crm/accountsAuth";
import { loadCrmInactivityExceptionsSafe } from "../lib/crm/inactivityExceptions";
import { loadCrmHomepage } from "../lib/crm/loadHomepage";
import { canAccessCrmProduct, readAllowedProducts, readTenantProductFlags } from "../lib/crm/productAccess";
import { nyToday } from "../lib/collections/aging";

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

  let warnings: string[] = [];
  let showManagerExceptions = false;
  let exceptions = null;
  let exceptionsError = "";
  let model: CrmSalesHome | null = null;
  if (canAccess && (await crmPageDenied())) {
    return <CrmPageAccessNotice title="Home" />;
  }
  if (canAccess) {
    const ctx = await resolveCrmPageContext();
    const loaded = await loadCrmHomepage({
      tenantId: ctx.tenantId,
      companyTag: ctx.companyTag,
      scope: ctx.scope,
    });
    warnings = loaded.warnings;
    showManagerExceptions = canViewCrmManagerExceptions(ctx.scope);
    model = buildCrmSalesHome({
      username: username,
      tenantName: tenantName,
      opportunities: loaded.opportunities,
      notes: loaded.notes,
      prospects: loaded.prospects,
      prospectsTruncated: loaded.prospectsTruncated,
    });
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
      model={model}
      wedge={crmHomepageWedge()}
      warnings={warnings}
      showManagerExceptions={showManagerExceptions}
      {...{ showCoaching: showManagerExceptions }}
      exceptions={exceptions}
      exceptionsError={exceptionsError}
      asOf={exceptions && exceptions.asOf ? exceptions.asOf : nyToday()}
    />
  );
}
