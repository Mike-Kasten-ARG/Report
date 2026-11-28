"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { formatMoney } from "../../../lib/format/display";
import { apiUiErrorText, PUBLIC_UI_ERROR_MESSAGE } from "../../../lib/http/publicErrorMessage";
import { SERVICE_SETTINGS_API, SERVICE_TECHNICIANS_API } from "../../../lib/service/routes";
import { SERVICE_ROLES, type ServiceRole, type ServiceSettingsRow, type ServiceTechnicianRow } from "../../../lib/service/types";

type SettingsPayload = { settings: ServiceSettingsRow; persisted: boolean };

function money(n: number) {
  return formatMoney(n, { digits: 2, empty: "$0.00" });
}

function asForm(settings: ServiceSettingsRow) {
  return {
    companyName: settings.companyName || "",
    companyPhone: settings.companyPhone || "",
    companyEmail: settings.companyEmail || "",
    companyAddress: settings.companyAddress || "",
    logoUrl: settings.logoUrl || "",
    laborRate: String(settings.laborRate),
    laborCost: Object.prototype.hasOwnProperty.call(settings, "laborCost") ? String(settings.laborCost) : "",
    taxPct: String(Math.round(settings.taxRate * 10000) / 100),
    marginPct: Object.prototype.hasOwnProperty.call(settings, "targetMargin")
      ? String(Math.round(settings.targetMargin * 10000) / 100)
      : "",
    aprPct: String(Math.round((settings.financeApr || 0) * 10000) / 100),
    financeTermMonths: String(settings.financeTermMonths || 60),
    dayStartHour: String(settings.dayStartHour),
    dayEndHour: String(settings.dayEndHour),
    timezone: settings.timezone,
    estimateTerms: settings.estimateTerms || "",
    invoiceTerms: settings.invoiceTerms || "",
  };
}

type FormState = ReturnType<typeof asForm>;

export default function SettingsView() {
  const [form, setForm] = useState<FormState | null>(null);
  const [persisted, setPersisted] = useState(false);
  const [technicians, setTechnicians] = useState<ServiceTechnicianRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showCostMargin, setShowCostMargin] = useState(false);
  const [newTech, setNewTech] = useState({
    name: "",
    trade: "",
    serviceRole: "technician" as ServiceRole,
    viewCostMargin: false,
  });

  const load = useCallback(async function () {
    setLoading(true);
    setError(null);
    try {
      const [settingsRes, techRes] = await Promise.all([fetch(SERVICE_SETTINGS_API), fetch(SERVICE_TECHNICIANS_API)]);
      const settingsBody = await settingsRes.json().catch(function () {
        return {};
      });
      const techBody = await techRes.json().catch(function () {
        return {};
      });
      if (!settingsRes.ok) {
        setError(apiUiErrorText(settingsBody.error || settingsBody, settingsRes.status));
        return;
      }
      if (!techRes.ok) {
        setError(apiUiErrorText(techBody.error || techBody, techRes.status));
        return;
      }
      const payload = settingsBody as SettingsPayload;
      setForm(asForm(payload.settings));
      setShowCostMargin(Object.prototype.hasOwnProperty.call(payload.settings, "laborCost"));
      setPersisted(!!payload.persisted);
      setTechnicians(Array.isArray(techBody.technicians) ? techBody.technicians : []);
    } catch {
      setError(PUBLIC_UI_ERROR_MESSAGE);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(function () {
    load();
  }, [load]);

  function patch<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(function (prev) {
      if (!prev) return prev;
      return { ...prev, [key]: value };
    });
  }

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setFlash(null);
    setError(null);
    try {
      const res = await fetch(SERVICE_SETTINGS_API, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: form.companyName,
          companyPhone: form.companyPhone,
          companyEmail: form.companyEmail,
          companyAddress: form.companyAddress,
          logoUrl: form.logoUrl,
          laborRate: Number(form.laborRate),
          ...(showCostMargin
            ? { laborCost: Number(form.laborCost), targetMargin: Number(form.marginPct) / 100 }
            : {}),
          taxRate: Number(form.taxPct) / 100,
          financeApr: Number(form.aprPct) / 100,
          financeTermMonths: Number(form.financeTermMonths),
          dayStartHour: Number(form.dayStartHour),
          dayEndHour: Number(form.dayEndHour),
          timezone: form.timezone,
          estimateTerms: form.estimateTerms,
          invoiceTerms: form.invoiceTerms,
        }),
      });
      const body = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) {
        setError(apiUiErrorText(body.error || body, res.status));
        return;
      }
      const payload = body as SettingsPayload;
      setForm(asForm(payload.settings));
      setPersisted(true);
      setFlash("Settings saved.");
    } catch {
      setError(PUBLIC_UI_ERROR_MESSAGE);
    } finally {
      setSaving(false);
    }
  }

  async function onAddTech(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setFlash(null);
    const res = await fetch(SERVICE_TECHNICIANS_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newTech),
    });
    const body = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) {
      setError(apiUiErrorText(body.error || body, res.status));
      return;
    }
    setNewTech({ name: "", trade: "", serviceRole: "technician", viewCostMargin: false });
    setFlash("Technician added.");
    await load();
  }

  async function onToggleCostMargin(tech: ServiceTechnicianRow) {
    setError(null);
    const res = await fetch(SERVICE_TECHNICIANS_API + "/" + encodeURIComponent(tech.id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ viewCostMargin: !tech.viewCostMargin }),
    });
    const body = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) {
      setError(apiUiErrorText(body.error || body, res.status));
      return;
    }
    await load();
  }

  async function onResetCostMargin(tech: ServiceTechnicianRow) {
    setError(null);
    const res = await fetch(SERVICE_TECHNICIANS_API + "/" + encodeURIComponent(tech.id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ viewCostMargin: null }),
    });
    const body = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) {
      setError(apiUiErrorText(body.error || body, res.status));
      return;
    }
    await load();
  }

  async function onToggleActive(tech: ServiceTechnicianRow) {
    setError(null);
    const res = await fetch(SERVICE_TECHNICIANS_API + "/" + encodeURIComponent(tech.id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !tech.active }),
    });
    const body = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) {
      setError(apiUiErrorText(body.error || body, res.status));
      return;
    }
    await load();
  }

  async function onRemove(tech: ServiceTechnicianRow) {
    setError(null);
    const res = await fetch(SERVICE_TECHNICIANS_API + "/" + encodeURIComponent(tech.id), { method: "DELETE" });
    const body = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) {
      setError(apiUiErrorText(body.error || body, res.status));
      return;
    }
    setFlash("Technician removed.");
    await load();
  }

  return (
    <div data-testid="service-settings">
      <h1 className="text-2xl font-semibold tracking-tight text-m-text">Settings</h1>
      <p className="mt-1 mb-5 text-sm text-m-text-muted">
        Company letterhead, labor rates, tax on materials, and technicians. Rates are billed and burdened dollars per hour.
        {persisted ? "" : " Using defaults until you save."}
      </p>

      {error ? (
        <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-100" role="alert">
          {error}
        </p>
      ) : null}
      {flash ? (
        <p className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-100" role="status">
          {flash}
        </p>
      ) : null}

      {form ? (
        <form onSubmit={onSave} className="ui-card mb-6 space-y-4 p-4">
          <h2 className="text-base font-semibold text-m-text">Company</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Company name" value={form.companyName} onChange={function (v) { patch("companyName", v); }} />
            <Field label="Phone" value={form.companyPhone} onChange={function (v) { patch("companyPhone", v); }} />
            <Field label="Email" value={form.companyEmail} onChange={function (v) { patch("companyEmail", v); }} />
            <Field label="Logo URL" value={form.logoUrl} onChange={function (v) { patch("logoUrl", v); }} />
            <label className="sm:col-span-2 text-sm text-m-text-muted">
              Address
              <textarea className="ui-input mt-1 w-full" rows={2} value={form.companyAddress} onChange={function (e) { patch("companyAddress", e.target.value); }} />
            </label>
          </div>

          <h2 className="pt-2 text-base font-semibold text-m-text">Pricing</h2>
          <p className="text-xs text-m-text-muted">
            Labor billed {form.laborRate ? money(Number(form.laborRate)) : "—"}/h
            {showCostMargin ? " · burdened " + (form.laborCost ? money(Number(form.laborCost)) : "—") + "/h" : ""}
            {" · tax "}
            {form.taxPct}% on materials
            {showCostMargin ? " · target margin " + form.marginPct + "%" : ""}. Financing example {form.aprPct}% APR /{" "}
            {form.financeTermMonths} months.
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Labor rate $/h" value={form.laborRate} onChange={function (v) { patch("laborRate", v); }} />
            {showCostMargin ? (
              <Field label="Labor cost $/h" value={form.laborCost} onChange={function (v) { patch("laborCost", v); }} />
            ) : null}
            <Field label="Tax on materials %" value={form.taxPct} onChange={function (v) { patch("taxPct", v); }} />
            {showCostMargin ? (
              <Field label="Target margin %" value={form.marginPct} onChange={function (v) { patch("marginPct", v); }} />
            ) : null}
            <Field label="Finance APR %" value={form.aprPct} onChange={function (v) { patch("aprPct", v); }} />
            <Field label="Term (months)" value={form.financeTermMonths} onChange={function (v) { patch("financeTermMonths", v); }} />
            <Field label="Day start hour" value={form.dayStartHour} onChange={function (v) { patch("dayStartHour", v); }} />
            <Field label="Day end hour" value={form.dayEndHour} onChange={function (v) { patch("dayEndHour", v); }} />
            <Field label="Timezone" value={form.timezone} onChange={function (v) { patch("timezone", v); }} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-sm text-m-text-muted">
              Estimate terms
              <textarea className="ui-input mt-1 w-full" rows={3} value={form.estimateTerms} onChange={function (e) { patch("estimateTerms", e.target.value); }} />
            </label>
            <label className="text-sm text-m-text-muted">
              Invoice terms
              <textarea className="ui-input mt-1 w-full" rows={3} value={form.invoiceTerms} onChange={function (e) { patch("invoiceTerms", e.target.value); }} />
            </label>
          </div>
          <button type="submit" className="ui-btn-primary px-4 text-sm" disabled={saving}>
            {saving ? "Saving…" : "Save settings"}
          </button>
        </form>
      ) : (
        <p className="mb-6 text-sm text-m-text-muted">{loading ? "Loading…" : "No settings loaded."}</p>
      )}

      <section className="ui-card p-4" aria-label="Technicians">
        <h2 className="mb-3 text-base font-semibold text-m-text">Technicians</h2>
        {technicians.some(function (row) {
          return Object.prototype.hasOwnProperty.call(row, "viewCostMargin");
        }) ? (
          <p className="mb-3 text-xs text-m-text-muted">
            A soft-deleted technician row keeps denying cost &amp; margin changes until it is unlinked or its role is changed.
          </p>
        ) : null}
        <form onSubmit={onAddTech} className="mb-4 flex flex-wrap items-end gap-2">
          <Field label="Name" value={newTech.name} onChange={function (v) { setNewTech({ ...newTech, name: v }); }} />
          <Field label="Trade" value={newTech.trade} onChange={function (v) { setNewTech({ ...newTech, trade: v }); }} />
          <label className="text-sm text-m-text-muted">
            Role
            <select
              className="ui-input mt-1"
              value={newTech.serviceRole}
              onChange={function (e) {
                const serviceRole = e.target.value as ServiceRole;
                setNewTech({ ...newTech, serviceRole: serviceRole, viewCostMargin: serviceRole !== "technician" });
              }}
            >
              {SERVICE_ROLES.map(function (role) {
                return (
                  <option key={role} value={role}>
                    {role}
                  </option>
                );
              })}
            </select>
          </label>
          {technicians.some(function (row) {
            return Object.prototype.hasOwnProperty.call(row, "viewCostMargin");
          }) ? (
            <label className="flex items-center gap-2 text-sm text-m-text-muted">
              <input
                type="checkbox"
                checked={newTech.viewCostMargin}
                onChange={function (e) {
                  setNewTech({ ...newTech, viewCostMargin: e.target.checked });
                }}
              />
              View cost &amp; margin
            </label>
          ) : null}
          <button type="submit" className="ui-btn-primary px-3 text-sm">
            Add
          </button>
        </form>
        {technicians.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-m-text-muted">
                <tr>
                  <th className="py-2 pr-2 font-medium">Name</th>
                  {technicians.some(function (row) {
                    return Object.prototype.hasOwnProperty.call(row, "viewCostMargin");
                  }) ? (
                    <th className="py-2 pr-2 font-medium whitespace-nowrap">View cost &amp; margin</th>
                  ) : null}
                  <th className="py-2 pr-2 font-medium">Trade</th>
                  <th className="py-2 pr-2 font-medium">Role</th>
                  <th className="py-2 pr-2 font-medium">Active</th>
                  <th className="py-2 font-medium"> </th>
                </tr>
              </thead>
              <tbody>
                {technicians.map(function (tech) {
                  return (
                    <tr key={tech.id} className="border-t border-m-border/70">
                      <td className="py-2 pr-2">
                        <span className="font-medium text-m-text">{tech.name}</span>
                        {tech.initials ? <span className="ml-2 text-xs text-m-text-muted">{tech.initials}</span> : null}
                      </td>
                      {Object.prototype.hasOwnProperty.call(tech, "viewCostMargin") ? (
                        <td className="py-2 pr-2">
                          <div className="flex flex-col items-start gap-1">
                            {tech.userId ? (
                              <>
                                <button
                                  type="button"
                                  className="ui-btn whitespace-nowrap px-2 text-xs"
                                  onClick={function () {
                                    onToggleCostMargin(tech);
                                  }}
                                >
                                  {tech.viewCostMarginExplicit
                                    ? tech.viewCostMargin
                                      ? "On"
                                      : "Off"
                                    : tech.viewCostMargin
                                      ? "Default (On)"
                                      : "Default (Off)"}
                                </button>
                                {tech.viewCostMarginExplicit ? (
                                  <button
                                    type="button"
                                    className="text-xs text-m-text-muted underline"
                                    onClick={function () {
                                      onResetCostMargin(tech);
                                    }}
                                  >
                                    Reset to default
                                  </button>
                                ) : null}
                              </>
                            ) : (
                              <span className="text-xs text-m-text-muted whitespace-nowrap" title="Link a login first">
                                {tech.viewCostMargin ? "Default (On)" : "Default (Off)"}
                              </span>
                            )}
                          </div>
                        </td>
                      ) : null}
                      <td className="py-2 pr-2 text-m-text-muted">{tech.trade || "—"}</td>
                      <td className="py-2 pr-2 text-m-text-muted">{tech.serviceRole}</td>
                      <td className="py-2 pr-2">
                        <button type="button" className="ui-btn px-2 text-xs" onClick={function () { onToggleActive(tech); }}>
                          {tech.active ? "Active" : "Inactive"}
                        </button>
                      </td>
                      <td className="py-2 text-right">
                        <button type="button" className="ui-btn whitespace-nowrap px-2 text-xs" onClick={function () { onRemove(tech); }}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-m-text-muted">{loading ? "Loading…" : "No technicians yet."}</p>
        )}
      </section>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="text-sm text-m-text-muted">
      {label}
      <input className="ui-input mt-1 w-full" value={value} onChange={function (e) { onChange(e.target.value); }} />
    </label>
  );
}