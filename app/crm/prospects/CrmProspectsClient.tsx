"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import CrmListPending from "../../components/crm/CrmListPending";
import { UiEmpty, UiError } from "../../components/UiStates";
import type { CrmProspect } from "../../lib/crm/prospectModel";
import { createCrmProspectRequest, fetchCrmProspects } from "../../lib/crm/prospectsClient";
import { crmProspectHref, crmProspectsHref } from "../../lib/crm/prospectRoutes";

function dash(value: string): string {
  return value ? value : "—";
}

export default function CrmProspectsClient({ initialQ }: { initialQ?: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initialQ || "");
  const [appliedQ, setAppliedQ] = useState(initialQ || "");
  const [contactName, setContactName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [prospects, setProspects] = useState<CrmProspect[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setError("");
      fetchCrmProspects({ q: appliedQ }).then(function (data) {
        if (cancelled) return;
        setProspects(data.prospects);
        setError(data.error || "");
        setLoading(false);
      });
      return function () {
        cancelled = true;
      };
    },
    [appliedQ, reloadToken]
  );

  function onSearch(event: FormEvent) {
    event.preventDefault();
    const next = q.trim();
    setAppliedQ(next);
    router.replace(crmProspectsHref(next));
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    if (!contactName.trim() && !companyName.trim()) {
      setFormError("Enter a contact name or company/account name.");
      return;
    }
    setSaving(true);
    const result = await createCrmProspectRequest({
      contactName: contactName,
      companyName: companyName,
      email: email,
      phone: phone,
      notes: notes,
    });
    setSaving(false);
    if (!result.prospect) {
      setFormError(result.error || "Failed to create prospect");
      return;
    }
    setContactName("");
    setCompanyName("");
    setEmail("");
    setPhone("");
    setNotes("");
    router.push(crmProspectHref(result.prospect.id));
  }

  return (
    <div className="mt-6 space-y-6">
      <form onSubmit={onCreate} className="ui-card p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Create Prospect</h2>
            <p className="mt-1 text-sm text-m-text-muted">
              Saves as a Lead on <code className="text-white/80">public.crm_opportunities</code>. Matching
              accounts are linked; unmatched company names stay on the opportunity.
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Contact name</span>
            <input
              className="ui-input"
              value={contactName}
              autoComplete="name"
              onChange={function (e) {
                setContactName(e.target.value);
              }}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">
              Company / account name
            </span>
            <input
              className="ui-input"
              value={companyName}
              autoComplete="organization"
              onChange={function (e) {
                setCompanyName(e.target.value);
              }}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Email</span>
            <input
              className="ui-input"
              type="email"
              value={email}
              autoComplete="email"
              onChange={function (e) {
                setEmail(e.target.value);
              }}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Phone</span>
            <input
              className="ui-input"
              type="tel"
              value={phone}
              autoComplete="tel"
              onChange={function (e) {
                setPhone(e.target.value);
              }}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Notes</span>
            <textarea
              className="ui-input min-h-24"
              value={notes}
              onChange={function (e) {
                setNotes(e.target.value);
              }}
            />
          </label>
        </div>
        {formError ? (
          <p className="mt-3 text-sm text-red-300" role="alert">
            {formError}
          </p>
        ) : null}
        <div className="mt-4">
          <button type="submit" className="ui-btn-primary px-4" disabled={saving}>
            {saving ? "Saving…" : "Save prospect"}
          </button>
        </div>
      </form>

      <form onSubmit={onSearch} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="block flex-1">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-m-text-muted">Search prospects</span>
          <input
            className="ui-input"
            type="search"
            value={q}
            placeholder="Contact, company, email, or phone"
            onChange={function (e) {
              setQ(e.target.value);
            }}
          />
        </label>
        <button type="submit" className="ui-btn px-4">
          Search
        </button>
      </form>

      {error ? (
        <UiError error={error} />
      ) : loading ? (
        <CrmListPending label="Loading prospects" />
      ) : prospects.length === 0 ? (
        <UiEmpty>
          {appliedQ
            ? "No Lead-stage prospects match “" + appliedQ + "”."
            : "No prospects yet. Create one above — unmatched companies stay unlinked until Hermes confirms a dedicated table."}
        </UiEmpty>
      ) : (
        <div className="ui-card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-m-border px-4 py-3">
            <p className="text-sm text-m-text-muted">
              {prospects.length} {prospects.length === 1 ? "prospect" : "prospects"}
              {appliedQ ? " matching “" + appliedQ + "”" : ""} · stage Lead
            </p>
            <button
              type="button"
              className="text-sm text-m-text-muted hover:text-white"
              onClick={function () {
                setReloadToken(function (n) {
                  return n + 1;
                });
              }}
            >
              Refresh
            </button>
          </div>
          <div className="overflow-x-auto table-scroll">
            <table className="w-full min-w-[44rem] text-sm">
              <thead>
                <tr className="border-b border-m-border">
                  <th className="px-4 py-3 text-left font-medium text-m-text-muted">Contact</th>
                  <th className="px-4 py-3 text-left font-medium text-m-text-muted">Company</th>
                  <th className="px-4 py-3 text-left font-medium text-m-text-muted">Email</th>
                  <th className="px-4 py-3 text-left font-medium text-m-text-muted">Phone</th>
                  <th className="px-4 py-3 text-left font-medium text-m-text-muted">Account</th>
                </tr>
              </thead>
              <tbody>
                {prospects.map(function (prospect) {
                  return (
                    <tr key={prospect.id} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                      <td className="px-4 py-3">
                        <Link
                          href={crmProspectHref(prospect.id)}
                          className="font-medium text-white hover:text-m-accent hover:underline underline-offset-2"
                        >
                          {prospect.contactName || prospect.opportunityName || "Untitled prospect"}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-white/90">{dash(prospect.companyName)}</td>
                      <td className="px-4 py-3 text-white/90">{dash(prospect.email)}</td>
                      <td className="px-4 py-3 text-white/90">{dash(prospect.phone)}</td>
                      <td className="px-4 py-3">
                        {prospect.accountHref && prospect.nteCustomerId ? (
                          <Link href={prospect.accountHref} className="text-m-accent hover:underline">
                            {prospect.accountName || prospect.nteCustomerId}
                          </Link>
                        ) : (
                          <span className="text-m-text-muted">Unmatched</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
