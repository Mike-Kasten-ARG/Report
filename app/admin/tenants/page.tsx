"use client";

/** Soft-scaffold under /admin/tenants. Coder 1 owns Admin shell + Master gate. */
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { tenantUiLabel } from "../../lib/auth/tenantFilter";
import { deletedTenantNotice, parseDeletedTenantTag } from "../../lib/auth/tenantMaster";
import {
  ADMIN_TENANTS_API_PATH,
  adminTenantHref,
  productAccessSummary,
  type AdminTenantRow,
} from "../../lib/auth/adminTenants";
import { MASTER_PRODUCT_FLAGS, type TenantProductFlags } from "../../lib/auth/productAccess";
import { displayCode, displayStatus } from "../../lib/format/quality";
import AskMikeAdminEmptyState from "../../components/admin/AskMikeAdminEmptyState";
import AskMikeAdminErrorState from "../../components/admin/AskMikeAdminErrorState";
import AskMikeAdminLoading from "../../components/admin/AskMikeAdminLoading";
import TenantProductChecks from "./TenantProductChecks";

type UnmappedTag = {
  companyTag: string;
  rows: number;
  tables: string[];
};

export default function AdminTenantsListPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tenants, setTenants] = useState<AdminTenantRow[]>([]);
  const [unmapped, setUnmapped] = useState<UnmappedTag[]>([]);
  const [canWrite, setCanWrite] = useState(true);
  const [productSetupError, setProductSetupError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(function () {
    const tag = parseDeletedTenantTag(searchParams && searchParams.get("deleted"));
    return tag ? deletedTenantNotice(tag) : "";
  });
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [companyTag, setCompanyTag] = useState("");

  async function reload() {
    const res = await fetch(ADMIN_TENANTS_API_PATH);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load tenants");
    setTenants(Array.isArray(data.tenants) ? data.tenants : []);
    setUnmapped(Array.isArray(data.unmappedNteTags) ? data.unmappedNteTags : []);
    setCanWrite(data.canWrite !== false);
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

  useEffect(
    function () {
      const deleted = parseDeletedTenantTag(searchParams && searchParams.get("deleted"));
      if (!deleted) return;
      setNotice(deletedTenantNotice(deleted));
      router.replace("/admin/tenants");
    },
    [router, searchParams]
  );

  async function createTenant(nextName: string, nextTag: string) {
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch(ADMIN_TENANTS_API_PATH, {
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

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-1">Tenants</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Master-only tenant catalog. Sign-in tenants live in <span className="text-white">public.tenants</span>. The
        company tag must match <span className="text-white">nte_*</span> <span className="text-white">tenant_id</span>{" "}
        (for example <span className="text-white">mg</span>). Open a row to edit the display name, product access, or
        deactivate.
      </p>
      {error ? (
        <div className="mb-4">
          <AskMikeAdminErrorState error={error} />
        </div>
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
          Checked products appear in the logo switcher and are allowed on routes for users in that tenant. Unchecked
          hides the menu and blocks those paths. Edit flags on the tenant detail.
        </p>
        <div className="border border-m-border rounded-md p-3 mb-1">
          <p className="text-xs uppercase tracking-wide text-m-text-muted mb-2">Master login / access</p>
          <TenantProductChecks idPrefix="master-access" value={MASTER_PRODUCT_FLAGS} locked />
          <p className="mt-2 text-xs text-m-text-muted">Master always has BI + CRM + Collections. These boxes cannot be unchecked.</p>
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
            <label htmlFor="admin-tenant-company-tag" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Company tag
            </label>
            <input
              id="admin-tenant-company-tag"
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
            <label htmlFor="admin-tenant-name" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Display name
            </label>
            <input
              id="admin-tenant-name"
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
          className="mt-4 px-4 py-2 rounded bg-m-accent text-m-on-accent text-sm font-semibold disabled:opacity-50"
        >
          {pending ? "Saving…" : "Add tenant"}
        </button>
      </form>

      <h2 className="text-sm font-semibold text-white mb-3">Existing tenants</h2>
      {loading ? <AskMikeAdminLoading label="Loading tenants" /> : null}
      {!loading && !error && tenants.length === 0 ? (
        <AskMikeAdminEmptyState
          title="No tenants yet"
          body="Add a company tag to create the first tenant. Matching NTE tags can be added from the list above when they appear."
        />
      ) : null}
      {!loading && tenants.length ? (
        <div className="overflow-x-auto table-scroll bg-m-card border border-m-border rounded-lg">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b border-m-border">
                <th className="px-4 py-3 text-left font-medium text-m-text-muted">Name</th>
                <th className="px-4 py-3 text-left font-medium text-m-text-muted">Company tag</th>
                <th className="px-4 py-3 text-left font-medium text-m-text-muted">Status</th>
                <th className="px-4 py-3 text-left font-medium text-m-text-muted">Products</th>
              </tr>
            </thead>
            <tbody>
              {tenants.map(function (t) {
                const products: TenantProductFlags = t.products || { bi: true, crm: false, collections: false };
                return (
                  <tr key={t.id} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                    <td className="px-4 py-3">
                      <Link
                        href={adminTenantHref(t.id)}
                        className="font-medium text-white hover:text-m-accent hover:underline underline-offset-2"
                      >
                        {tenantUiLabel(t)}
                      </Link>
                      {t.slug ? <p className="mt-0.5 text-xs text-m-text-muted font-mono">slug {t.slug}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-white/90 font-mono">{displayCode(t.companyTag)}</td>
                    <td className="px-4 py-3 text-white/90">{displayStatus(t.active ? "active" : "inactive")}</td>
                    <td className="px-4 py-3 text-white/90">{productAccessSummary(products)}</td>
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
