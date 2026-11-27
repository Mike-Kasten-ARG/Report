"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatMoney } from "../../../lib/format/display";
import { SERVICE_CUSTOMERS_API, serviceCustomerHref } from "../../../lib/service/_b_routes";
import { btnGhost, btnPrimary, inputClass, ServiceError, ServiceHeading, tdClass, thClass, UiEmpty, UiLoading } from "../_ui";

type Row = {
  id: string;
  name: string;
  customerType: string;
  phone: string | null;
  member: boolean;
  primaryAddress: string | null;
  locationCount: number;
  equipmentCount: number;
  balance: number;
};

export default function CustomersList() {
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number>();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", customerType: "Residential", phone: "", email: "" });

  const load = useCallback(
    function () {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (type !== "all") params.set("type", type);
      if (q.trim()) params.set("q", q.trim());
      fetch(SERVICE_CUSTOMERS_API + "?" + params.toString(), { cache: "no-store" })
        .then(async function (res) {
          const body = await res.json().catch(function () {
            return { error: "Couldn't load" };
          });
          setStatus(res.status);
          if (!res.ok || body.error) {
            setError(body.error || "Couldn't load");
            setRows([]);
          } else {
            setRows(Array.isArray(body.customers) ? body.customers : []);
          }
          setLoading(false);
        })
        .catch(function () {
          setError("Couldn't load");
          setLoading(false);
        });
    },
    [type, q]
  );

  useEffect(
    function () {
      load();
    },
    [load]
  );

  async function create() {
    const res = await fetch(SERVICE_CUSTOMERS_API, {
      method: "POST",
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
    setCreating(false);
    setForm({ name: "", customerType: "Residential", phone: "", email: "" });
    load();
  }

  return (
    <div>
      <ServiceHeading
        eyebrow="AskMike Service"
        title="Customers"
        sub={rows.length + " customers"}
        actions={
          <button type="button" className={btnPrimary} onClick={function () { setCreating(true); }}>
            New customer
          </button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {["all", "Residential", "Commercial"].map(function (id) {
          return (
            <button key={id} type="button" className={type === id ? btnPrimary : btnGhost} onClick={function () { setType(id); }}>
              {id === "all" ? "All" : id}
            </button>
          );
        })}
        <input className={inputClass + " max-w-xs"} placeholder="Search name, phone, address" value={q} onChange={function (e) { setQ(e.target.value); }} />
      </div>
      {creating ? (
        <div className="mb-4 grid gap-2 rounded-lg border border-m-border bg-m-card p-4 sm:grid-cols-2">
          <input className={inputClass} placeholder="Name" value={form.name} onChange={function (e) { setForm({ ...form, name: e.target.value }); }} />
          <select className={inputClass} value={form.customerType} onChange={function (e) { setForm({ ...form, customerType: e.target.value }); }}>
            <option>Residential</option>
            <option>Commercial</option>
          </select>
          <input className={inputClass} placeholder="Phone" value={form.phone} onChange={function (e) { setForm({ ...form, phone: e.target.value }); }} />
          <input className={inputClass} placeholder="Email" value={form.email} onChange={function (e) { setForm({ ...form, email: e.target.value }); }} />
          <div className="flex gap-2 sm:col-span-2">
            <button type="button" className={btnPrimary} onClick={create}>Create</button>
            <button type="button" className={btnGhost} onClick={function () { setCreating(false); }}>Cancel</button>
          </div>
        </div>
      ) : null}
      {loading ? <UiLoading label="Loading customers" /> : null}
      {error ? <ServiceError error={error} status={status} onRetry={load} /> : null}
      {!loading && !error && rows.length === 0 ? <UiEmpty>No customers match this search.</UiEmpty> : null}
      {!loading && !error && rows.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-m-border">
          <table className="min-w-full text-sm">
            <thead className="bg-m-card">
              <tr>
                <th className={thClass}>Name</th>
                <th className={thClass}>Type</th>
                <th className={thClass}>Phone</th>
                <th className={thClass}>Primary address</th>
                <th className={thClass}>Equipment</th>
                <th className={thClass}>Balance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(function (row) {
                return (
                  <tr key={row.id} className="border-t border-m-border hover:bg-white/5">
                    <td className={tdClass}>
                      <Link className="font-medium text-white hover:text-m-accent" href={serviceCustomerHref(row.id)}>
                        {row.name}
                      </Link>
                      {row.member ? <span className="ml-2 rounded-full bg-m-accent/20 px-2 py-0.5 text-xs text-m-accent">Member</span> : null}
                    </td>
                    <td className={tdClass}>{row.customerType}</td>
                    <td className={tdClass}>{row.phone || "—"}</td>
                    <td className={tdClass}>
                      {row.primaryAddress || "—"}
                      {row.locationCount > 1 ? <span className="text-m-text-muted"> +{row.locationCount - 1} more location</span> : null}
                    </td>
                    <td className={tdClass}>{row.equipmentCount}</td>
                    <td className={tdClass + (row.balance > 0 ? " text-alert-critical" : "")}>{formatMoney(row.balance)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
