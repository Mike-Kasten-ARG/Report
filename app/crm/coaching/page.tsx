import type { Metadata } from "next";
import Link from "next/link";
import CrmCoachingWorkspace from "../../components/crm/CrmCoachingWorkspace";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import { canViewCrmCoaching } from "../../lib/crm/coachingModel";
import { loadCrmCoachingSafe } from "../../lib/crm/coachingLoad";
import CrmPickOneCompany from "../../components/crm/CrmPickOneCompany";
import { crmPageCombinedDenied, resolveCrmPageContext } from "../../lib/crm/accountsAuth";
import { demoPayload } from "../../lib/demo/session";
import { CRM_TODAY_HREF } from "../../lib/crm/nav";
import { CRM_OPPORTUNITIES_DASH_HREF } from "../../lib/crm/opportunityRoutes";
import { coachingEmptyCopy } from "../../lib/crm/coachingModel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Coaching · Ask Mike CRM",
  description: "Sales-manager coaching — conversion, coverage, stale deals, follow-up compliance, and the team leaderboard.",
};

export default async function CrmCoachingPage() {
  if (await crmPageCombinedDenied()) {
    return <CrmPickOneCompany title="Coaching" />;
  }
  const ctx = await resolveCrmPageContext();
  const allowed = canViewCrmCoaching(ctx.scope);
  if (!allowed) {
    const copy = coachingEmptyCopy("no-book");
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <CrmPageHeader title="Coaching">{copy.body}</CrmPageHeader>
        <div className="mt-6">
          <CrmEmptyState
            title={copy.title}
            body={copy.body}
            action={
              <Link href={CRM_TODAY_HREF} className="ui-btn px-4">
                Today’s follow-ups
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const loaded = await loadCrmCoachingSafe({ tenantId: ctx.tenantId, scope: ctx.scope });
  const coaching = await demoPayload(loaded.data);
  const scopeLabel =
    ctx.scope.role === "master"
      ? "Master book — all owners."
      : ctx.scope.salesmanKeys && ctx.scope.salesmanKeys.length
        ? "Manager book — team codes " + ctx.scope.salesmanKeys.join(", ") + "."
        : "Manager book — full tenant.";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <CrmPageHeader title="Coaching">
          Conversion, pipeline coverage, stale deals, follow-up compliance, and performance by salesperson. {scopeLabel}{" "}
          Stays on this book — not the Manager Dashboard.
        </CrmPageHeader>
        <div className="flex flex-wrap gap-2">
          <Link href={CRM_TODAY_HREF} className="inline-flex min-h-10 items-center rounded-full border border-m-accent/40 bg-m-dark/60 px-3.5 text-sm font-medium text-white hover:border-m-accent hover:bg-m-card">
            Today
          </Link>
          <Link href={CRM_OPPORTUNITIES_DASH_HREF} className="inline-flex min-h-10 items-center rounded-full border border-m-accent/40 bg-m-dark/60 px-3.5 text-sm font-medium text-white hover:border-m-accent hover:bg-m-card">
            Manager Dashboard
          </Link>
        </div>
      </div>
      <CrmCoachingWorkspace data={coaching} error={loaded.error} />
    </div>
  );
}
