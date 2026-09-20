"use client";

import { useEffect, useState, type FormEvent } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import CrmListPending from "../../components/crm/CrmListPending";
import CrmUiError from "../../components/crm/CrmUiError";
import { crmUserFacingError } from "../../lib/crm/userFacing";
import type { CrmProspect } from "../../lib/crm/prospectModel";
import { createCrmProspectRequest, fetchCrmProspects } from "../../lib/crm/prospectsClient";
import ProspectDetailDrawer from "./ProspectDetailDrawer";

function dash(value: string): string {
  return value ? value : "—";
}

export default function AccountsProspectsPanel({ initialProspectId }: { initialProspectId?: string }) {
  const [openForm, setOpenForm] = useState(false);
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
  const [selected, setSelected] = useState<CrmProspect | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setError("");
      fetchCrmProspects().then(function (data) {
        if (cancelled) return;
        setProspects(data.prospects);
        setError(data.error || "");
        setLoading(false);
        const openId = String(initialProspectId || "").trim();
        if (openId) {
          for (let i = 0; i < data.prospects.length; i++) {
            if (data.prospects[i].id === openId) {
              setSelected(data.prospects[i]);
              break;
            }
          }
        }
      });
      return function () {
        cancelled = true;
      };
    },
    [initialProspectId, reloadToken]
  );

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    if (!companyName.trim()) {
      setFormError("Company / account name is required.");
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
      setFormError(crmUserFacingError(result.error || "Failed to create prospect"));
      return;
    }
    setContactName("");
    setCompanyName("");
    setEmail("");
    setPhone("");
    setNotes("");
    setOpenForm(false);
    setSelected(result.prospect);
    setProspects(function (rows) {
      return [result.prospect as CrmProspect].concat(rows);
    });
    setProspectQuery(result.prospect.id);
  }

  function setProspectQuery(id?: string) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("prospect", id);
    else url.searchParams.delete("prospect");
    const qs = url.searchParams.toString();
    window.history.replaceState(null, "", url.pathname + (qs ? "?" + qs : ""));
  }

  function closeDrawer() {
    setSelected(null);
    setProspectQuery();
  }

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-m-text-muted">
          Capture a company that is not yet an account.
        </p>
        <button
          type="button"
          className="ui-btn-primary px-4"
          onClick={function () {
            setOpenForm(function (open) {
              return !open;
            });
            setFormError("");
          }}
        >
          {openForm ? "Cancel" : "+ Create"}
        </button>
      </div>

      {openForm ? (
        <form onSubmit={onCreate} className="ui-card mt-4 p-4">
          <h2 className="text-sm font-semibold text-white">Create Prospect</h2>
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
                required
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
      ) : null}

      <div className="mt-6">
        <h2 className="text-lg font-semibold text-white">Prospects</h2>
        {error ? (
          <div className="mt-3">
            <CrmUiError error={error} />
          </div>
        ) : loading ? (
          <div className="mt-3">
            <CrmListPending label="Loading prospects" />
          </div>
        ) : prospects.length === 0 ? (
          <div className="mt-3">
            <CrmEmptyState
              title="No prospects yet"
              body="Use + Create to add a company that is not an account yet."
            />
          </div>
        ) : (
          <div className="ui-card mt-3 overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-m-border px-4 py-3">
              <p className="text-sm text-m-text-muted">
                {prospects.length} {prospects.length === 1 ? "prospect" : "prospects"}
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
              <table className="w-full min-w-[40rem] text-sm">
                <thead>
                  <tr className="border-b border-m-border">
                    <th className="px-4 py-3 text-left font-medium text-m-text-muted">Company</th>
                    <th className="px-4 py-3 text-left font-medium text-m-text-muted">Contact</th>
                    <th className="px-4 py-3 text-left font-medium text-m-text-muted">Email</th>
                    <th className="px-4 py-3 text-left font-medium text-m-text-muted">Phone</th>
                    <th className="px-4 py-3 text-left font-medium text-m-text-muted">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {prospects.map(function (prospect) {
                    return (
                      <tr key={prospect.id} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            className="font-medium text-white hover:text-m-accent hover:underline underline-offset-2"
                            onClick={function () {
                              setSelected(prospect);
                              setProspectQuery(prospect.id);
                            }}
                          >
                            {prospect.companyName}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-white/90">{dash(prospect.contactName)}</td>
                        <td className="px-4 py-3 text-white/90">{dash(prospect.email)}</td>
                        <td className="px-4 py-3 text-white/90">{dash(prospect.phone)}</td>
                        <td className="px-4 py-3 text-white/90">{dash(prospect.status)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      <ProspectDetailDrawer prospect={selected} onClose={closeDrawer} />
    </div>
  );
}
