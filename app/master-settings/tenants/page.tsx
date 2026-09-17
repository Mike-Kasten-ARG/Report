"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { tenantUiLabel } from "../../lib/auth/tenantFilter";

type TenantRow = {
  id: string;
  name: string;
  slug: string | null;
  companyTag: string;
  active: boolean;
  displayLabel: string;
};

type UnmappedTag = {
  companyTag: string;
  rows: number;
  tables: string[];
};

export default function TenantMasterPage() {
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [unmapped, setUnmapped] = useState<UnmappedTag[]>([]);
  const [canWrite, setCanWrite] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [companyTag, setCompanyTag] = useState("");

  async function reload() {
    const res = await fetch("/api/master-settings/tenants");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load tenants");
    setTenants(Array.isArray(data.tenants) ? data.tenants : []);
    setUnmapped(Array.isArray(data.unmappedNteTags) ? data.unmappedNteTags : []);
    setCanWrite(data.canWrite !== false);
  }

  useEffect(function () {
    reload()
      .catch(function (err: { message?: string }) {
        setError(err && err.message ? String(err.message) : "Failed to load tenants");
      })
      .finally(function () {
        setLoading(false);
      });
  }, []);

  async function createTenant(nextName: string, nextTag: string) {
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch("/api/master-settings/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nextName, companyTag: nextTag }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Create failed");
      setName("");
      setCompanyTag("");
      setNotice("Tenant created. Master can pick it on Select tenant or the tenant switcher — no membership needed.");
      await reload();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Create failed");
    }
    setPending(false);
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    await createTenant(name, companyTag);
  }

  async function onToggle(tenant: TenantRow) {
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch("/api/master-settings/tenants", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: tenant.id, active: !tenant.active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setNotice(tenant.active ? "Tenant deactivated." : "Tenant reactivated.");
      await reload();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Update failed");
    }
    setPending(false);
  }

  return (
    <div className="max-w-5xl">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Master Settings</p>
      <h1 className="text-2xl font-bold text-white mb-1">Tenants</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Sign-in tenants live in <span className="text-white">public.tenants</span>. The company tag must match{" "}
        <span className="text-white">nte_*</span> <span className="text-white">tenant_id</span> (for example{" "}
        <span className="text-white">mg</span>). Loading extract rows is not enough. After you add a tenant, pick it
        from Select tenant — master does not need a membership. Then attach end users in{" "}
        <Link href="/master-settings/users" className="text-m-accent hover:underline">
          User Master
        </Link>
        .
      </p>
      {error ? (
        <p className="mb-4 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? <p className="mb-4 text-sm text-emerald-300">{notice}</p> : null}
      {!canWrite ? (
        <p className="mb-4 text-sm text-amber-200" role="status">
          The app role can read tenants but cannot insert yet. As the database owner run the GRANT in{" "}
          <span className="text-white">app/lib/tenants/schema.sql</span>, then reload this page.
        </p>
      ) : null}

      {unmapped.length ? (
        <div className="bg-m-card border border-m-border rounded-lg p-4 mb-6">
          <h2 className="text-sm font-semibold text-white mb-2">NTE company tags not signed in yet</h2>
          <p className="text-xs text-m-text-muted mb-3">
            Found on extract tables, with no matching public.tenants.company_tag. Tabs and spaces are stripped.
          </p>
          <ul className="space-y-2">
            {unmapped.map(function (row) {
              return (
                <li key={row.companyTag} className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-white font-mono">{row.companyTag}</span>
                  <span className="text-xs text-m-text-muted">
                    {row.rows} rows · {row.tables.join(", ")}
                  </span>
                  <button
                    type="button"
                    disabled={pending || !canWrite}
                    onClick={function () {
                      setCompanyTag(row.companyTag);
                      setName(row.companyTag.toUpperCase());
                      createTenant(row.companyTag.toUpperCase(), row.companyTag);
                    }}
                    className="px-2 py-1 rounded text-xs border border-m-border text-white hover:border-m-accent disabled:opacity-50"
                  >
                    Add tenant
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <form onSubmit={onCreate} className="bg-m-card border border-m-border rounded-lg p-4 mb-8">
        <h2 className="text-sm font-semibold text-white mb-3">Add tenant</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="tenant-company-tag" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Company tag
            </label>
            <input
              id="tenant-company-tag"
              value={companyTag}
              autoComplete="off"
              onChange={function (e) {
                setCompanyTag(e.target.value);
              }}
              placeholder="mg"
              disabled={pending || !canWrite}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent disabled:opacity-50"
            />
            <p className="mt-1 text-xs text-m-text-muted">Must match the NTE tenant_id exactly after trim (yb, mg).</p>
          </div>
          <div>
            <label htmlFor="tenant-name" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Display name
            </label>
            <input
              id="tenant-name"
              value={name}
              autoComplete="off"
              onChange={function (e) {
                setName(e.target.value);
              }}
              placeholder="Optional — defaults to the tag"
              disabled={pending || !canWrite}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent disabled:opacity-50"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={pending || !canWrite || !companyTag.trim()}
          className="mt-4 px-4 py-2 rounded bg-m-accent text-black text-sm font-semibold disabled:opacity-50"
        >
          {pending ? "Saving…" : "Add tenant"}
        </button>
      </form>

      <h2 className="text-sm font-semibold text-white mb-3">Existing tenants</h2>
      {loading ? <p className="text-sm text-m-text-muted">Loading tenants…</p> : null}
      {!loading && tenants.length === 0 ? <p className="text-sm text-m-text-muted">No tenants yet.</p> : null}
      <ul className="space-y-3">
        {tenants.map(function (t) {
          return (
            <li key={t.id} className="bg-m-card border border-m-border rounded-lg p-4 flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-white">{tenantUiLabel(t)}</p>
                <p className="text-xs text-m-text-muted font-mono">
                  {t.companyTag}
                  {t.slug ? " · slug " + t.slug : ""}
                  {t.active ? "" : " · inactive"}
                </p>
              </div>
              <button
                type="button"
                disabled={pending || !canWrite}
                onClick={function () {
                  onToggle(t);
                }}
                className="px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
              >
                {t.active ? "Deactivate" : "Reactivate"}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
