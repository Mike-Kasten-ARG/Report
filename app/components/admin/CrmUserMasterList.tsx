"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ADMIN_API_CRM_USERS,
  ADMIN_CRM_USER_MASTER_TITLE,
  ADMIN_USERS_HREF,
  adminCrmUserHref,
} from "../../lib/admin/routes";
import { tenantUiLabel } from "../../lib/auth/tenantFilter";
import AskMikeAdminEmptyState from "./AskMikeAdminEmptyState";
import AskMikeAdminErrorState from "./AskMikeAdminErrorState";
import AskMikeAdminLoading from "./AskMikeAdminLoading";
import AskMikeAdminPageHeader from "./AskMikeAdminPageHeader";

type TenantOpt = { id: string; name: string; companyTag: string };
type UserRow = {
  id: string;
  username: string;
  active: boolean;
  isMaster: boolean;
  forceDemo?: boolean;
  enabled: boolean;
  granted: boolean;
  book: string;
  role: string | null;
  slsmanCodes: string[];
};

function first(search: URLSearchParams, key: string) {
  return String(search.get(key) || "").trim();
}

export default function CrmUserMasterList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [tenantId, setTenantId] = useState(first(searchParams, "tenantId"));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(first(searchParams, "q"));
  const [tenantCrm, setTenantCrm] = useState(false);

  const query = useMemo(
    function () {
      const params = new URLSearchParams();
      if (tenantId) params.set("tenantId", tenantId);
      if (q.trim()) params.set("q", q.trim());
      return params.toString();
    },
    [tenantId, q]
  );

  useEffect(
    function () {
      const next = query ? pathname + "?" + query : pathname;
      router.replace(next, { scroll: false });
    },
    [pathname, query, router]
  );

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      const apiQuery = tenantId ? "tenantId=" + encodeURIComponent(tenantId) : "";
      fetch(ADMIN_API_CRM_USERS + (apiQuery ? "?" + apiQuery : ""))
        .then(function (res) {
          return res.json().then(function (data) {
            if (!res.ok) throw new Error(data.error || "Failed to load CRM users");
            return data;
          });
        })
        .then(function (data) {
          if (cancelled) return;
          setUsers(Array.isArray(data.users) ? data.users : []);
          setTenants(Array.isArray(data.tenants) ? data.tenants : []);
          setTenantCrm(!!data.tenantCrm);
          if (!tenantId && data.tenant && data.tenant.id) setTenantId(String(data.tenant.id));
          setError("");
        })
        .catch(function (e) {
          if (cancelled) return;
          setError(e && e.message ? String(e.message) : "Failed to load CRM users");
        })
        .finally(function () {
          if (!cancelled) setLoading(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [tenantId]
  );

  const needle = q.trim().toLowerCase();
  const visible = users.filter(function (u) {
    if (!needle) return true;
    if (u.username.toLowerCase().indexOf(needle) >= 0) return true;
    if ((u.book || "").toLowerCase().indexOf(needle) >= 0) return true;
    return false;
  });

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <AskMikeAdminPageHeader title={ADMIN_CRM_USER_MASTER_TITLE}>
            Tenant-scoped CRM access and book role. Grants persist on public.crm_user_access;
            Inform codes stay on public.crm_user_salesman. BI identity and memberships stay on User
            Master.
          </AskMikeAdminPageHeader>
        </div>
        <Link
          href={ADMIN_USERS_HREF}
          className="px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent"
        >
          BI User Master
        </Link>
      </div>

      <section className="card-shell mb-5">
        <div className="p-4 sm:p-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="crm-user-tenant" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Tenant
            </label>
            <select
              id="crm-user-tenant"
              value={tenantId}
              onChange={function (e) {
                setTenantId(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              {tenants.map(function (t) {
                return (
                  <option key={t.id} value={t.id}>
                    {tenantUiLabel(t)}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="crm-user-search" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Search
            </label>
            <input
              id="crm-user-search"
              value={q}
              onChange={function (e) {
                setQ(e.target.value);
              }}
              placeholder="Username or book"
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            />
          </div>
        </div>
        <p className="px-4 sm:px-5 pb-4 text-xs text-m-text-muted">
          Tenant CRM product is {tenantCrm ? "on" : "off"}. Master and Demo keep CRM even when the
          tenant flag is off.
        </p>
      </section>

      {error ? (
        <div className="mb-4">
          <AskMikeAdminErrorState error={error} />
        </div>
      ) : null}

      {loading ? <AskMikeAdminLoading label="Loading CRM users" /> : null}
      {!loading && visible.length === 0 ? (
        <AskMikeAdminEmptyState
          title="No CRM users on this tenant"
          body="Attach people in BI User Master first, then grant CRM access here. Lists stay on the selected tenant."
          action={
            <Link
              href={ADMIN_USERS_HREF}
              className="px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90"
            >
              Open User Master
            </Link>
          }
        />
      ) : null}

      {!loading && visible.length ? (
        <section className="card-shell overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-m-text-muted border-b border-m-border">
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">CRM access</th>
                  <th className="px-4 py-3 font-medium">Book</th>
                  <th className="px-4 py-3 font-medium text-right">Open</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(function (u) {
                  return (
                    <tr key={u.id} className="border-b border-m-border last:border-0">
                      <td className="px-4 py-3">
                        <Link
                          href={adminCrmUserHref(u.id, tenantId)}
                          className="font-medium text-white hover:text-m-accent"
                        >
                          {u.username}
                        </Link>
                        {u.isMaster ? (
                          <span className="ml-2 text-[11px] uppercase tracking-wide text-m-accent">master</span>
                        ) : null}
                        {u.forceDemo ? (
                          <span className="ml-2 text-[11px] uppercase tracking-wide text-m-text-muted">demo</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-m-text-muted">{u.granted ? "On" : "Off"}</td>
                      <td className="px-4 py-3 text-m-text-muted">{u.book}</td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={adminCrmUserHref(u.id, tenantId)}
                          className="text-xs text-m-accent hover:underline"
                        >
                          Edit CRM
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
