"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CrmPageHeader from "../../../components/crm/CrmPageHeader";
import { UiError, UiLoading } from "../../../components/UiStates";
import type { CrmProspect } from "../../../lib/crm/prospectModel";
import { fetchCrmProspect } from "../../../lib/crm/prospectsClient";
import { CRM_PROSPECTS_HREF } from "../../../lib/crm/prospectRoutes";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="ui-card px-4 py-3">
      <dt className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm text-white">{children}</dd>
    </div>
  );
}

function dash(value: string): string {
  return value ? value : "—";
}

export default function ProspectDetailClient({ prospectId }: { prospectId: string }) {
  const [prospect, setProspect] = useState<CrmProspect | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setError("");
      fetchCrmProspect(prospectId).then(function (data) {
        if (cancelled) return;
        setProspect(data.prospect);
        setError(data.error || (data.prospect ? "" : "Prospect not found"));
        setLoading(false);
      });
      return function () {
        cancelled = true;
      };
    },
    [prospectId]
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <Link href={CRM_PROSPECTS_HREF} className="text-sm text-m-text-muted hover:text-white">
        ← Prospects
      </Link>
      {loading ? (
        <div className="mt-6">
          <UiLoading label="Loading prospect" />
        </div>
      ) : error ? (
        <div className="mt-6">
          <UiError title="Prospect" error={error} />
        </div>
      ) : prospect ? (
        <>
          <div className="mt-4">
            <CrmPageHeader title={prospect.contactName || prospect.companyName || prospect.opportunityName || "Prospect"}>
              Lead-stage prospect. Storage is Path A (
              <code className="text-white/80">public.crm_opportunities</code>
              {prospect.stage && prospect.stage !== "Lead" ? "; current stage " + prospect.stage : ""}
              ).
            </CrmPageHeader>
          </div>
          <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Contact name">{dash(prospect.contactName)}</Field>
            <Field label="Company / account">{dash(prospect.companyName)}</Field>
            <Field label="Email">
              {prospect.email ? (
                <a href={"mailto:" + prospect.email} className="text-m-accent hover:underline">
                  {prospect.email}
                </a>
              ) : (
                "—"
              )}
            </Field>
            <Field label="Phone">
              {prospect.phone ? (
                <a href={"tel:" + prospect.phone} className="text-m-accent hover:underline">
                  {prospect.phone}
                </a>
              ) : (
                "—"
              )}
            </Field>
            <Field label="Account">
              {prospect.accountHref && prospect.nteCustomerId ? (
                <span>
                  <Link href={prospect.accountHref} className="font-medium text-m-accent hover:underline">
                    {prospect.accountName || prospect.nteCustomerId}
                  </Link>
                  <p className="mt-1 text-xs text-m-text-muted">
                    Linked nteCustomerId <code className="text-white/80">{prospect.nteCustomerId}</code>
                  </p>
                </span>
              ) : (
                <span>
                  Unmatched
                  {prospect.companyName ? (
                    <p className="mt-1 text-xs text-m-text-muted">
                      Company stored on the opportunity until an account matches.
                    </p>
                  ) : null}
                </span>
              )}
            </Field>
            <Field label="Stage">{dash(prospect.stage)}</Field>
            <Field label="Notes">{dash(prospect.notes)}</Field>
          </dl>
        </>
      ) : null}
    </div>
  );
}
