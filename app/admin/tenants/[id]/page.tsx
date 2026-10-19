"use client";

/** Soft-scaffold tenant detail. Coder 1 owns Admin shell + Master gate. */
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { tenantUiLabel } from "../../../lib/auth/tenantFilter";
import { TAG_LOCKED_REASON } from "../../../lib/tenants/tagKeyedTables";
import {
  ADMIN_TENANTS_LIST_PATH,
  adminTenantApiPath,
  type AdminTenantRow,
} from "../../../lib/auth/adminTenants";
import { type TenantProductFlags } from "../../../lib/auth/productAccess";
import { displayCode, displayStatus } from "../../../lib/format/quality";
import AskMikeAdminErrorState from "../../../components/admin/AskMikeAdminErrorState";
import AskMikeAdminLoading from "../../../components/admin/AskMikeAdminLoading";
import TenantProductChecks from "../TenantProductChecks";

export default function AdminTenantDetailPage() {
  const params = useParams();
  const router = useRouter();
  const tenantId = String(params && params.id ? params.id : "").trim();
  const [tenant, setTenant] = useState<AdminTenantRow | null>(null);
  const [canWrite, setCanWrite] = useState(true);
  const [canWriteProducts, setCanWriteProducts] = useState(true);
  const [productSetupError, setProductSetupError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [companyTag, setCompanyTag] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  async function reload() {
    if (!tenantId) throw new Error("tenantId is required");
    const res = await fetch(adminTenantApiPath(tenantId));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load tenant");
    const next = data.tenant as AdminTenantRow;
    setTenant(next);
    setName(next && next.name ? next.name : "");
    setSlug(next && next.slug ? next.slug : "");
    setCompanyTag(next && next.companyTag ? next.companyTag : "");
    setCanWrite(data.canWrite !== false);
    setCanWriteProducts(data.canWriteProducts !== false);
    setProductSetupError(data.productAccessSetupError ? String(data.productAccessSetupError) : "");
  }

  useEffect(
    function () {
      if (!tenantId) {
        setError("tenantId is required");
        setLoading(false);
        return;
      }
      reload()
        .catch(function (err: { message?: string }) {
          setError(err && err.message ? String(err.message) : "Failed to load tenant");
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [tenantId]
  );

  async function patch(body: Record<string, unknown>, okNotice: string) {
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch(adminTenantApiPath(tenantId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setNotice(okNotice);
      await reload();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Update failed");
    }
    setPending(false);
  }

  async function onSaveIdentity(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = { name: name, slug: slug };
    if (tenant && tenant.tagEditable !== false) body.companyTag = companyTag;
    await patch(body, "Tenant saved.");
  }

  async function onToggle() {
    if (!tenant) return;
    await patch(
      { active: !tenant.active },
      tenant.active ? "Tenant deactivated." : "Tenant reactivated."
    );
  }

  async function onProducts(products: TenantProductFlags) {
    if (!tenant) return;
    await patch({ products: products }, "Product access saved for " + tenantUiLabel(tenant) + ".");
  }

  async function onDelete() {
    if (!tenant) return;
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch(adminTenantApiPath(tenantId), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmId: deleteConfirm }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed");
      router.push(ADMIN_TENANTS_LIST_PATH + "?deleted=" + encodeURIComponent(tenant.companyTag || tenant.slug || tenant.id));
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Delete failed");
      setPending(false);
    }
  }

  if (loading) {
    return <AskMikeAdminLoading label="Loading tenant" />;
  }

  if (!tenant) {
    return (
      <AskMikeAdminErrorState
        title="Tenant not found"
        error={error || "This tenant is missing or could not be loaded."}
        action={
          <Link href={ADMIN_TENANTS_LIST_PATH} className="text-sm text-m-accent hover:underline">
            Back to tenants
          </Link>
        }
      />
    );
  }

  const products = tenant.products || { bi: true, crm: false, collections: false };

  return (
    <div>
      <p className="mb-3">
        <Link href={ADMIN_TENANTS_LIST_PATH} className="text-sm text-m-accent hover:underline">
          Back to tenants
        </Link>
      </p>
      <h1 className="text-2xl font-bold text-white mb-1">{tenantUiLabel(tenant)}</h1>
      <p className="text-sm text-m-text-muted mb-6">
        {displayCode(tenant.companyTag)}
        {tenant.slug ? " · slug " + tenant.slug : ""}
        {" · "}
        {displayStatus(tenant.active ? "active" : "inactive")}
      </p>
      {error ? (
        <div className="mb-4">
          <AskMikeAdminErrorState error={error} />
        </div>
      ) : null}
      {notice ? <p className="mb-4 text-sm text-emerald-300">{notice}</p> : null}
      {!canWrite ? (
        <p className="mb-4 text-sm text-amber-200" role="status">
          The app role can read tenants but cannot update yet. As the database owner run the GRANT in{" "}
          <span className="text-white">app/lib/tenants/schema.sql</span>, then reload this page.
        </p>
      ) : null}
      {productSetupError ? (
        <p className="mb-4 text-sm text-amber-200" role="status">
          Product access table is not writable yet. As the database owner run{" "}
          <span className="text-white">app/lib/auth/productAccess.sql</span>, then reload this page.
        </p>
      ) : null}

      <form onSubmit={onSaveIdentity} className="bg-m-card border border-m-border rounded-lg p-4 mb-6">
        <h2 className="text-sm font-semibold text-white mb-3">Name, slug, and company tag</h2>
        <p className="text-xs text-m-text-muted mb-3">
          Master-only. Slug is unique across all tenants, including deleted ones. Company tag can change only when this
          tenant has no warehouse or tag-keyed app rows.
        </p>
        <label htmlFor="admin-tenant-edit-name" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
          Name
        </label>
        <input
          id="admin-tenant-edit-name"
          value={name}
          autoComplete="off"
          onChange={function (e) {
            setName(e.target.value);
          }}
          disabled={pending || !canWrite}
          className="w-full max-w-md bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent disabled:opacity-50 mb-3"
        />
        <label htmlFor="admin-tenant-edit-slug" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
          Slug
        </label>
        <input
          id="admin-tenant-edit-slug"
          value={slug}
          autoComplete="off"
          onChange={function (e) {
            setSlug(e.target.value);
          }}
          disabled={pending || !canWrite}
          className="w-full max-w-md bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent disabled:opacity-50 mb-3"
        />
        <label htmlFor="admin-tenant-edit-tag" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
          Company tag
        </label>
        <input
          id="admin-tenant-edit-tag"
          value={companyTag}
          autoComplete="off"
          onChange={function (e) {
            setCompanyTag(e.target.value);
          }}
          readOnly={tenant.tagEditable === false}
          disabled={pending || !canWrite || tenant.tagEditable === false}
          className="w-full max-w-md bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent disabled:opacity-50"
        />
        {tenant.tagEditable === false ? (
          <p className="mt-1 text-xs text-m-text-muted">{tenant.tagLockedReason || TAG_LOCKED_REASON}</p>
        ) : null}
        <button
          type="submit"
          disabled={pending || !canWrite || !name.trim()}
          className="mt-4 px-4 py-2 rounded bg-m-accent text-m-on-accent text-sm font-semibold disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save"}
        </button>
      </form>

      <div className="bg-m-card border border-m-border rounded-lg p-4 mb-6">
        <h2 className="text-sm font-semibold text-white mb-1">Authentication / product access</h2>
        <p className="text-xs text-m-text-muted mb-3">
          Checked products appear in the logo switcher and are allowed on routes for users in that tenant.
        </p>
        <TenantProductChecks
          idPrefix={"tenant-" + tenant.id}
          value={products}
          disabled={pending || !canWriteProducts}
          onChange={function (next) {
            onProducts(next);
          }}
        />
      </div>

      <div className="bg-m-card border border-m-border rounded-lg p-4">
        <h2 className="text-sm font-semibold text-white mb-2">{tenant.active ? "Deactivate" : "Reactivate"}</h2>
        <p className="text-xs text-m-text-muted mb-3">
          Inactive tenants drop off Select tenant and the switcher. The last active tenant cannot be deactivated.
        </p>
        <button
          type="button"
          disabled={pending || !canWrite}
          onClick={onToggle}
          className="px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
        >
          {tenant.active ? "Deactivate" : "Reactivate"}
        </button>
      </div>

      <div className="bg-m-card border border-m-border rounded-lg p-4 mt-6">
        <h2 className="text-sm font-semibold text-white mb-2">Delete tenant</h2>
        <p className="text-xs text-m-text-muted mb-3">
          Master-only soft delete. The tenant row and warehouse data stay, but it is hidden from pickers, switchers,
          and scope. Memberships and product access for this tenant are removed. Type the exact tenant id or company
          tag to enable Delete.
        </p>
        {deleteOpen ? (
          <div>
            <label htmlFor="admin-tenant-delete-confirm" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Type {tenant.companyTag || tenant.id} to confirm
            </label>
            <input
              id="admin-tenant-delete-confirm"
              value={deleteConfirm}
              autoComplete="off"
              onChange={function (e) {
                setDeleteConfirm(e.target.value);
              }}
              disabled={pending || !canWrite}
              className="w-full max-w-md bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent disabled:opacity-50"
            />
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pending || !canWrite || !deleteConfirmMatches(deleteConfirm, tenant)}
                onClick={onDelete}
                className="px-3 py-2 rounded border border-red-500/60 text-xs text-red-200 hover:border-red-400 disabled:opacity-50"
              >
                {pending ? "Deleting…" : "Delete"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={function () {
                  setDeleteOpen(false);
                  setDeleteConfirm("");
                }}
                className="px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={pending || !canWrite}
            onClick={function () {
              setDeleteOpen(true);
            }}
            className="px-3 py-2 rounded border border-red-500/60 text-xs text-red-200 hover:border-red-400 disabled:opacity-50"
          >
            Delete tenant
          </button>
        )}
      </div>
    </div>
  );
}

function deleteConfirmMatches(value: string, tenant: AdminTenantRow) {
  const wanted = String(value || "").trim().toLowerCase();
  if (!wanted) return false;
  if (wanted === String(tenant.id || "").trim().toLowerCase()) return true;
  if (wanted === String(tenant.companyTag || "").trim().toLowerCase()) return true;
  if (tenant.slug && wanted === String(tenant.slug).trim().toLowerCase()) return true;
  return false;
}
