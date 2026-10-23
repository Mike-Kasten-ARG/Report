"use client";

import { CRM_PRODUCT_NAME } from "../../lib/brand";
import { openAskMike } from "../../lib/askMikeOpen";
import type { CrmBookScope } from "../../lib/auth/crmRoles";
import type { CrmSalesHome } from "../../lib/crm/home";
import { CRM_HOMEPAGE_HERO, type CrmHomepageWedge } from "../../lib/crm/homepage";
import type { CrmInactivityPayload } from "../../lib/crm/inactivityExceptionsModel";
import { DataTimestamp } from "../DashLoadStates";
import BrandMark from "../BrandMark";
import CrmHomeDesk from "./CrmHomeDesk";
import CrmManagerExceptionsPanel from "./CrmManagerExceptionsPanel";

type CrmHomepageProps = {
  username: string;
  tenantName: string;
  canAccess: boolean;
  model: CrmSalesHome | null;
  wedge: CrmHomepageWedge;
  warnings: string[];
  showManagerExceptions?: boolean;
  exceptions?: CrmInactivityPayload | null;
  exceptionsError?: string;
  asOf?: string | null;
  owner?: string;
  scope?: CrmBookScope | null;
  showCoaching?: boolean;
};

function launchAskMike(question?: string, predict?: boolean) {
  openAskMike(question || "", predict ? { predict: true } : undefined);
}

export default function CrmHomepage({
  canAccess,
  model,
  wedge,
  warnings,
  showManagerExceptions,
  exceptions,
  exceptionsError,
  asOf,
  owner,
  scope,
}: CrmHomepageProps) {
  if (!canAccess) {
    return (
      <div className="relative mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Command center</p>
        <BrandMark variant="full" size="lg" alt={CRM_PRODUCT_NAME + " logo"} className="mb-4 mt-3" />
        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">CRM is not on this tenant</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-m-text-muted">
          Ask Mike CRM stays hidden until this tenant has the CRM product flag. Master access is unchanged.
        </p>
      </div>
    );
  }

  return (
    <div className="relative">
      {model ? (
        <CrmHomeDesk model={model} owner={owner} scope={scope}>
          <button
            type="button"
            onClick={function () {
              launchAskMike(wedge.ask.question);
            }}
            className="ui-btn-primary px-4"
          >
            {wedge.ask.label}
          </button>
          <button
            type="button"
            onClick={function () {
              launchAskMike(wedge.predict.question, true);
            }}
            className="ui-btn px-4"
          >
            {wedge.predict.label}
          </button>
        </CrmHomeDesk>
      ) : null}

      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <section aria-label="Ask your book" className="sr-only">
          <h2>{wedge.title}</h2>
          <p>{wedge.blurb}</p>
          <p>{CRM_HOMEPAGE_HERO}</p>
        </section>

        <section aria-label="CRM KPIs" className="sr-only">
          <p>Pipeline KPIs from CRM opportunities, prospects, and quotes</p>
        </section>

        {warnings.length ? (
          <p className="mb-4 text-sm text-amber-200" role="status">
            {warnings[0]}
            {warnings.length > 1 ? " +" + (warnings.length - 1) + " more." : ""}
          </p>
        ) : null}

        <DataTimestamp
          asOf={asOf || (exceptions && exceptions.asOf)}
          extra="Pipeline KPIs from CRM opportunities, prospects, and quotes"
        />

        {showManagerExceptions ? (
          <div className="mb-8 mt-4">
            <CrmManagerExceptionsPanel data={exceptions} error={exceptionsError} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
