"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { tenantUiLabel } from "../../lib/auth/tenantFilter";
import {
  MASTER_PRODUCT_FLAGS,
  PRODUCT_ACCESS_IDS,
  PRODUCT_ACCESS_LABELS,
  type ProductAccessId,
  type TenantProductFlags,
} from "../../lib/auth/productAccess";

type TenantRow = {
  id: string;
  name: string;
  slug: string | null;
  companyTag: string;
  active: boolean;
  displayLabel: string;
  products: TenantProductFlags;
};

type UnmappedTag = {
  companyTag: string;
  rows: number;
  tables: string[];
};

function ProductChecks(props: {
  idPrefix: string;
  value: TenantProductFlags;
  locked?: boolean;
  disabled?: boolean;
  onChange?: (next: TenantProductFlags) => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {PRODUCT_ACCESS_IDS.map(function (id: ProductAccessId) {
        const inputId = props.idPrefix + "-" + id;
        return (
          <label
            key={id}
            htmlFor={inputId}
            className={`flex items-center gap-2 text-sm py-0.5 ${
              props.locked ? "text-m-text-muted" : "text-white"
            }`}
          >
            <input
              id={inputId}
              type="checkbox"
              checked={!!props.value[id]}
              disabled={props.locked || props.disabled}
              onChange={function () {
                if (props.locked || !props.onChange) return;
                const next = {
                  bi: props.value.bi,
                  crm: props.value.crm,
                  collections: props.value.collections,
                };
                next[id] = !props.value[id];
                props.onChange(next);
              }}
            />
            <span>
              {PRODUCT_ACCESS_LABELS[id]}
              {id === "bi" ? <span className="text-xs text-m-text-muted"> · Ask Mike BI</span> : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export default function TenantMasterPage() {
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [unmapped, setUnmapped] = useState<UnmappedTag[]>([]);
  const [canWrite, setCanWrite] = useState(true);
  const [canWriteProducts, setCanWriteProducts] = useState(true);
  const [productSetupError, setProductSetupError] = useState("");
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
    setCanWriteProducts(data.canWriteProducts !== false);
    setProductSetupError(data.productAccessSetupError ? String(data.productAccessSetupError) : "");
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

  async function onProducts(tenant: TenantRow, products: TenantProductFlags) {
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch("/api/master-settings/tenants", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: tenant.id, products: products }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setNotice("Product access saved for " + tenantUiLabel(tenant) + ".");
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
        <Link href="/admin/users" className="text-m-accent hover:underline">
          User Master
        </Link>
        . Grant CRM access on{" "}
        <Link href="/admin/crm-users" className="text-m-accent hover:underline">
          CRM User Master
        </Link>
        . Map those users to Inform salesman codes on{" "}
        <Link href="/master-settings/crm-salesman" className="text-m-accent hover:underline">
          CRM salesman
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
      {productSetupError ? (
        <p className="mb-4 text-sm text-amber-200" role="status">
          Product access table is not writable yet. As the database owner run{" "}
          <span className="text-white">app/lib/auth/productAccess.sql</span>, then reload this page.
        </p>
      ) : null}

      <div className="bg-m-card border border-m-border rounded-lg p-4 mb-6">
        <h2 className="text-sm font-semibold text-white mb-1">Authentication / product access</h2>
        <p className="text-xs text-m-text-muted mb-3">
          Checked products appear in the logo switcher and are allowed on routes for users in that tenant.
          Unchecked hides the menu and blocks those paths.
        </p>
        <div className="border border-m-border rounded-md p-3 mb-1">
          <p className="text-xs uppercase tracking-wide text-m-text-muted mb-2">Master login / access</p>
          <ProductChecks idPrefix="master-access" value={MASTER_PRODUCT_FLAGS} locked />
          <p className="mt-2 text-xs text-m-text-muted">
            Master always has BI + CRM + Collections. These boxes cannot be unchecked.
          </p>
        </div>
      </div>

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
          const products = t.products || { bi: true, crm: false, collections: false };
          return (
            <li key={t.id} className="bg-m-card border border-m-border rounded-lg p-4">
              <div className="flex flex-wrap items-center gap-3">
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
              </div>
              <div className="mt-3 pt-3 border-t border-m-border">
                <p className="text-xs uppercase tracking-wide text-m-text-muted mb-2">Authentication / product access</p>
                <ProductChecks
                  idPrefix={"tenant-" + t.id}
                  value={products}
                  disabled={pending || !canWriteProducts}
                  onChange={function (next) {
                    onProducts(t, next);
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
