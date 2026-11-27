"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatMoney } from "../../../lib/format/display";
import {
  SERVICE_CUSTOMERS_API,
  SERVICE_CUSTOMERS_HREF,
  SERVICE_LOCATIONS_API,
  serviceInvoiceHref,
  serviceJobHref,
} from "../../../lib/service/routes";
import EquipmentTable from "./EquipmentTable";
import { btnGhost, btnPrimary, inputClass, ServiceError, ServiceHeading, tdClass, thClass, UiLoading } from "../b/_ui";

type Location = {
  id: string;
  label: string;
  address: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  isPrimary: boolean;
};

type Detail = {
  id: string;
  name: string;
  customerType: string;
  phone: string | null;
  email: string | null;
  member: boolean;
  customerSince: number | null;
  notes: string | null;
  billingAddress: string | null;
  billingCity: string | null;
  billingState: string | null;
  billingZip: string | null;
  locations: Location[];
  jobs: { id: string; number: number; jobType: string; summary: string; status: string }[];
  invoices: { id: string; number: number; invoiceDate: string | null; total: number; status: string }[];
};

export default function CustomerDetail({ customerId }: { customerId: string }) {
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number>();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", customerType: "Residential", phone: "", email: "", notes: "" });
  const [locForm, setLocForm] = useState<{ id?: string; label: string; address: string; city: string; state: string; zip: string } | null>(null);

  const load = useCallback(
    function () {
      setLoading(true);
      setError(null);
      fetch(SERVICE_CUSTOMERS_API + "/" + encodeURIComponent(customerId), { cache: "no-store" })
        .then(async function (res) {
          const body = await res.json().catch(function () {
            return { error: "Couldn't load" };
          });
          setStatus(res.status);
          if (!res.ok || body.error) {
            setError(body.error || "Couldn't load");
            setData(null);
          } else {
            setData(body.customer);
            setForm({
              name: body.customer.name,
              customerType: body.customer.customerType,
              phone: body.customer.phone || "",
              email: body.customer.email || "",
              notes: body.customer.notes || "",
            });
          }
          setLoading(false);
        })
        .catch(function () {
          setError("Couldn't load");
          setLoading(false);
        });
    },
    [customerId]
  );

  useEffect(
    function () {
      load();
    },
    [load]
  );

  async function saveCustomer() {
    const res = await fetch(SERVICE_CUSTOMERS_API + "/" + encodeURIComponent(customerId), {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const body = await res.json().catch(function () {
      return { error: "Couldn't save" };
    });
    if (!res.ok || body.error) {
      setError(body.error || "Couldn't save");
      setStatus(res.status);
      return;
    }
    setEditing(false);
    load();
  }

  async function saveLocation() {
    if (!locForm) return;
    const url = locForm.id ? SERVICE_LOCATIONS_API + "/" + locForm.id : SERVICE_LOCATIONS_API;
    const res = await fetch(url, {
      method: locForm.id ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        customerId: customerId,
        label: locForm.label,
        address: locForm.address,
        city: locForm.city,
        state: locForm.state,
        zip: locForm.zip,
      }),
    });
    const body = await res.json().catch(function () {
      return { error: "Couldn't save" };
    });
    if (!res.ok || body.error) {
      setError(body.error || "Couldn't save");
      setStatus(res.status);
      return;
    }
    setLocForm(null);
    load();
  }

  if (loading) return <UiLoading label="Loading customer" />;
  if (error) return <ServiceError title="Customer" error={error} status={status} onRetry={load} />;
  if (!data) return null;

  return (
    <div>
      <ServiceHeading
        eyebrow="AskMike Service"
        title={data.name}
        sub={data.customerType + (data.customerSince ? " · customer since " + data.customerSince : "")}
        actions={
          <>
            <Link className={btnGhost} href={SERVICE_CUSTOMERS_HREF}>Back</Link>
            <button type="button" className={btnPrimary} onClick={function () { setEditing(true); }}>Edit</button>
          </>
        }
      />
      {data.member ? <p className="mb-4 text-sm text-m-text">Membership active</p> : null}
      {editing ? (
        <div className="mb-6 grid gap-2 rounded-lg border border-m-border bg-m-card p-4 sm:grid-cols-2">
          <input className={inputClass} value={form.name} onChange={function (e) { setForm({ ...form, name: e.target.value }); }} />
          <select className={inputClass} value={form.customerType} onChange={function (e) { setForm({ ...form, customerType: e.target.value }); }}>
            <option>Residential</option>
            <option>Commercial</option>
          </select>
          <input className={inputClass} value={form.phone} onChange={function (e) { setForm({ ...form, phone: e.target.value }); }} />
          <input className={inputClass} value={form.email} onChange={function (e) { setForm({ ...form, email: e.target.value }); }} />
          <textarea className={inputClass + " sm:col-span-2"} rows={3} value={form.notes} onChange={function (e) { setForm({ ...form, notes: e.target.value }); }} />
          <div className="flex gap-2">
            <button type="button" className={btnPrimary} onClick={saveCustomer}>Save</button>
            <button type="button" className={btnGhost} onClick={function () { setEditing(false); }}>Cancel</button>
          </div>
        </div>
      ) : null}
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {(data.locations || []).map(function (loc) {
            return (
              <div key={loc.id} className="rounded-lg border border-m-border bg-m-card p-4">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-medium text-white">{loc.label}{loc.isPrimary ? <span className="ml-2 text-xs text-m-text">Primary</span> : null}</p>
                    <p className="text-sm text-m-text-muted">{[loc.address, loc.city, loc.state, loc.zip].filter(Boolean).join(", ")}</p>
                  </div>
                  <button type="button" className={btnGhost} onClick={function () { setLocForm({ id: loc.id, label: loc.label, address: loc.address, city: loc.city || "", state: loc.state || "", zip: loc.zip || "" }); }}>Edit location</button>
                </div>
                <EquipmentTable locationId={loc.id} />
              </div>
            );
          })}
          <button type="button" className={btnPrimary} onClick={function () { setLocForm({ label: "Home", address: "", city: "", state: "", zip: "" }); }}>Add location</button>
        </div>
        <div className="space-y-4">
          <div className="rounded-lg border border-m-border bg-m-card p-4">
            <p className="text-xs uppercase tracking-wide text-m-text-muted">Contact</p>
            <p className="mt-2 text-sm text-white">{data.phone || "—"}</p>
            <p className="text-sm text-white">{data.email || "—"}</p>
            <p className="mt-2 text-xs text-m-text-muted">{(data.locations || []).length} location{(data.locations || []).length === 1 ? "" : "s"}</p>
          </div>
          <div className="rounded-lg border border-m-border bg-m-card p-4">
            <p className="mb-2 text-xs uppercase tracking-wide text-m-text-muted">Jobs</p>
            {(data.jobs || []).length === 0 ? <p className="text-sm text-m-text-muted">No jobs yet.</p> : (
              <ul className="space-y-1 text-sm">
                {data.jobs.map(function (job) {
                  return (
                    <li key={job.id}>
                      <Link className="text-m-text underline underline-offset-2" href={serviceJobHref(job.id)}>Job #{job.number}</Link>
                      <span className="text-white/80"> {job.jobType} · {job.summary} · {job.status}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
      {locForm ? (
        <div className="mb-6 grid gap-2 rounded-lg border border-m-border bg-m-card p-4 sm:grid-cols-2">
          <input className={inputClass} placeholder="Label" value={locForm.label} onChange={function (e) { setLocForm({ ...locForm, label: e.target.value }); }} />
          <input className={inputClass} placeholder="Address" value={locForm.address} onChange={function (e) { setLocForm({ ...locForm, address: e.target.value }); }} />
          <input className={inputClass} placeholder="City" value={locForm.city} onChange={function (e) { setLocForm({ ...locForm, city: e.target.value }); }} />
          <input className={inputClass} placeholder="State" value={locForm.state} onChange={function (e) { setLocForm({ ...locForm, state: e.target.value }); }} />
          <input className={inputClass} placeholder="ZIP" value={locForm.zip} onChange={function (e) { setLocForm({ ...locForm, zip: e.target.value }); }} />
          <div className="flex gap-2 sm:col-span-2">
            <button type="button" className={btnPrimary} onClick={saveLocation}>Save location</button>
            <button type="button" className={btnGhost} onClick={function () { setLocForm(null); }}>Cancel</button>
          </div>
        </div>
      ) : null}
      <div className="rounded-lg border border-m-border bg-m-card p-4">
        <p className="mb-2 text-xs uppercase tracking-wide text-m-text-muted">Invoices</p>
        {(data.invoices || []).length === 0 ? <p className="text-sm text-m-text-muted">No invoices yet.</p> : (
          <table className="min-w-full text-sm">
            <thead><tr><th className={thClass}>Invoice</th><th className={thClass}>Date</th><th className={thClass}>Total</th><th className={thClass}>Status</th></tr></thead>
            <tbody>
              {data.invoices.map(function (inv) {
                return (
                  <tr key={inv.id} className="border-t border-m-border">
                    <td className={tdClass}><Link className="text-m-text underline underline-offset-2" href={serviceInvoiceHref(inv.id)}>INV-{inv.number}</Link></td>
                    <td className={tdClass}>{inv.invoiceDate || "—"}</td>
                    <td className={tdClass}>{formatMoney(inv.total)}</td>
                    <td className={tdClass}>{inv.status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
