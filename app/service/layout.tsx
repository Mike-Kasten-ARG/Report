import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { SERVICE_PRODUCT_NAME } from "../lib/brand";
import { probeServiceSchema } from "../lib/service/db";
import { requireLiveSessionOrRedirect } from "../lib/auth/requireProductPage";
import { requireServicePage } from "../lib/service/requireServicePage";
import ServiceSetupNeeded from "../components/service/ServiceSetupNeeded";
import ServiceTopBar from "../components/service/ServiceTopBar";
import type { ServiceSetupStatus } from "../lib/service/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: SERVICE_PRODUCT_NAME,
  description: "Field service: dispatch, jobs, estimates, invoices and pricebook.",
};

/**
 * /service gate + states (A owns this file). Order:
 *  1. requireServicePage(): live session, Masters only while hidden (middleware also refuses).
 *  2. No single tenant selected → ask for one (Service never runs combined).
 *  3. Schema probe fails → "Setup needed" (owner-setup.sql not applied). No DDL from the app.
 * Section pages below only render when all three pass.
 */
export default async function ServiceLayout({ children }: { children: ReactNode }) {
  const page = await requireServicePage(await requireLiveSessionOrRedirect());
  const tenantId = page ? page.tenantId : "";
  const combined = page ? page.tenantSelection.toLowerCase() === "all" : false;
  if (!tenantId || combined) {
    return (
      <div className="mx-auto max-w-3xl" data-testid="service-pick-tenant">
        <h1 className="text-2xl font-bold text-m-text">{SERVICE_PRODUCT_NAME}</h1>
        <div className="mt-6 rounded-lg border border-m-border bg-m-card p-5">
          <p className="text-base font-semibold text-m-text">Pick one company</p>
          <p className="mt-2 text-sm text-m-text-muted">AskMike Service works on one company at a time.</p>
          <Link href="/login/select-tenant" className="mt-4 inline-flex h-10 items-center rounded-lg bg-m-accent px-4 text-sm font-semibold text-m-on-accent">
            Choose a company
          </Link>
        </div>
      </div>
    );
  }
  let setup: ServiceSetupStatus = { ready: false, missing: [] };
  let probeFailed = false;
  try {
    setup = await probeServiceSchema();
  } catch (e) {
    console.error("[service/layout] schema probe failed", e instanceof Error ? e.name : "error");
    probeFailed = true;
  }
  if (!setup.ready) {
    return <ServiceSetupNeeded missing={setup.missing} probeFailed={probeFailed} />;
  }
  return (
    <>
      <ServiceTopBar tenantName={page ? page.tenantName : ""} />
      {children}
    </>
  );
}
