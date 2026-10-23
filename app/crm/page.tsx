import type { Metadata } from "next";
import { auth } from "../../auth";
import CrmHomepage from "../components/crm/CrmHomepage";
import { tenantLabelFromSession } from "../lib/auth/tenantFilter";
import { demoEnabledFromUser, overlayTenantLabel } from "../lib/demo/overlay";
import { demoPayload } from "../lib/demo/session";
import { buildCrmSalesHome, type CrmSalesHome } from "../lib/crm/home";
import { crmHomepageWedge } from "../lib/crm/homepage";
import { canViewCrmManagerExceptions } from "../lib/auth/crmRoles";
import { resolveCrmPageContext } from "../lib/crm/accountsAuth";
import { loadCrmInactivityExceptionsSafe } from "../lib/crm/inactivityExceptions";
import { loadCrmHomepage } from "../lib/crm/loadHomepage";
import { opportunityMatchesOwnerFilter, ownerFilterFromParams } from "../lib/crm/ownerFilters";
import { scopeForOwnerFilter } from "../lib/crm/rolePreviewApply";
import { canAccessCrmProduct, readAllowedProducts, readTenantProductFlags } from "../lib/crm/productAccess";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Home · Ask Mike CRM",
  description: "Ask Mike CRM command center — Ask your book, Predict, pipeline KPIs, and next actions.",
};

export default async function CrmIndexPage({
  searchParams,
}: {
  searchParams?: { owner?: string | string[] };
}) {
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
  let owner = "";
  let bookScope = null as Awaited<ReturnType<typeof resolveCrmPageContext>>["scope"] | null;
  if (canAccess) {
    owner = ownerFilterFromParams(searchParams);
    const ctx = await resolveCrmPageContext();
    bookScope = ctx.scope;
    const narrowed = owner
      ? await scopeForOwnerFilter(ctx.scope, owner, { tenantId: ctx.tenantId })
      : { assignedNums: null as string[] | null };
    const loaded = await loadCrmHomepage({
      tenantId: ctx.tenantId,
      scope: ctx.scope,
      owner: owner,
      assignedNums: narrowed.assignedNums,
    });
    warnings = loaded.warnings;
    showManagerExceptions = canViewCrmManagerExceptions(ctx.scope);
    const opportunities = owner
      ? loaded.opportunities.filter(function (row) {
          return opportunityMatchesOwnerFilter(row, owner, ctx.scope);
        })
      : loaded.opportunities;
    model = buildCrmSalesHome({
      username: username,
      tenantName: tenantName,
      opportunities: opportunities,
      notes: loaded.notes,
      prospects: loaded.prospects,
      prospectsTruncated: loaded.prospectsTruncated,
      quotesConverted: loaded.kpis.quotesConverted,
      quotesTotal: loaded.kpis.quotes,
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
      asOf={exceptions && exceptions.asOf ? exceptions.asOf : new Date().toISOString().slice(0, 10)}
      owner={owner}
      scope={bookScope}
    />
  );
}
