"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ADMIN_API_USERS,
  ADMIN_CRM_USERS_HREF,
  ADMIN_USERS_NEW_HREF,
  adminUserHref,
} from "../../lib/admin/routes";
import { MEMBERSHIP_ROLE_LABELS, MEMBERSHIP_ROLES, type MembershipRole } from "../../lib/auth/roles";
import { tenantUiLabel } from "../../lib/auth/tenantFilter";
import AskMikeAdminEmptyState from "./AskMikeAdminEmptyState";
import AskMikeAdminErrorState from "./AskMikeAdminErrorState";
import AskMikeAdminLoading from "./AskMikeAdminLoading";
import AskMikeAdminPageHeader from "./AskMikeAdminPageHeader";

type TenantOpt = { id: string; name: string; companyTag: string };
type Membership = {
  tenantId: string;
  tenantName: string;
  tenantCompanyTag: string;
  role: string;
};
type UserRow = {
  id: string;
  username: string;
  active: boolean;
  isMaster: boolean;
  email?: string | null;
  seededMaster?: boolean;
  memberships: Membership[];
  roleLabels: string[];
};

function first(search: URLSearchParams, key: string) {
  return String(search.get(key) || "").trim();
}

export default function UserMasterList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(first(searchParams, "q"));
  const [qDebounced, setQDebounced] = useState(first(searchParams, "q"));
  const [status, setStatus] = useState(first(searchParams, "status") || "all");
  const [tenantId, setTenantId] = useState(first(searchParams, "tenantId"));
  const [role, setRole] = useState(first(searchParams, "role"));
  const [kind, setKind] = useState(first(searchParams, "kind") || "all");

  useEffect(
    function () {
      const handle = window.setTimeout(function () {
        setQDebounced(q);
      }, 200);
      return function () {
        window.clearTimeout(handle);
      };
    },
    [q]
  );

  const query = useMemo(
    function () {
      const params = new URLSearchParams();
      if (qDebounced.trim()) params.set("q", qDebounced.trim());
      if (status && status !== "all") params.set("status", status);
      if (tenantId) params.set("tenantId", tenantId);
      if (role) params.set("role", role);
      if (kind && kind !== "all") params.set("kind", kind);
      return params.toString();
    },
    [qDebounced, status, tenantId, role, kind]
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
      fetch(ADMIN_API_USERS + (query ? "?" + query : ""))
        .then(function (res) {
          return res.json().then(function (data) {
            if (!res.ok) throw new Error(data.error || "Failed to load users");
            return data;
          });
        })
        .then(function (data) {
          if (cancelled) return;
          setUsers(Array.isArray(data.users) ? data.users : []);
          setTenants(Array.isArray(data.tenants) ? data.tenants : []);
          setError("");
        })
        .catch(function (e) {
          if (cancelled) return;
          setError(e && e.message ? String(e.message) : "Failed to load users");
        })
        .finally(function () {
          if (!cancelled) setLoading(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [query]
  );

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <AskMikeAdminPageHeader title="User Master">
            Search and filter logins, then open a user to edit memberships and BI tab grants.
            Persistence is public.users / public.memberships. CRM access is on CRM User Master.
          </AskMikeAdminPageHeader>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={ADMIN_CRM_USERS_HREF}
            className="px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent"
          >
            CRM User Master
          </Link>
          <Link
            href={ADMIN_USERS_NEW_HREF}
            className="px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90"
          >
            Create user
          </Link>
        </div>
      </div>

      <section className="card-shell mb-5">
        <div className="p-4 sm:p-5 grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <label htmlFor="admin-user-search" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Search
            </label>
            <input
              id="admin-user-search"
              value={q}
              onChange={function (e) {
                setQ(e.target.value);
              }}
              placeholder="Username, email, tenant, role"
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            />
          </div>
          <div>
            <label htmlFor="admin-user-status" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Status
            </label>
            <select
              id="admin-user-status"
              value={status}
              onChange={function (e) {
                setStatus(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <div>
            <label htmlFor="admin-user-kind" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Kind
            </label>
            <select
              id="admin-user-kind"
              value={kind}
              onChange={function (e) {
                setKind(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="all">All</option>
              <option value="master">Master</option>
              <option value="end">End user</option>
            </select>
          </div>
          <div>
            <label htmlFor="admin-user-tenant" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Tenant
            </label>
            <select
              id="admin-user-tenant"
              value={tenantId}
              onChange={function (e) {
                setTenantId(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="">All tenants</option>
              {tenants.map(function (t) {
                return (
                  <option key={t.id} value={t.id}>
                    {tenantUiLabel(t)}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label htmlFor="admin-user-role" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Membership role
            </label>
            <select
              id="admin-user-role"
              value={role}
              onChange={function (e) {
                setRole(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="">Any role</option>
              {MEMBERSHIP_ROLES.map(function (r) {
                return (
                  <option key={r} value={r}>
                    {MEMBERSHIP_ROLE_LABELS[r as MembershipRole]}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </section>

      {error ? (
        <div className="mb-4">
          <AskMikeAdminErrorState error={error} />
        </div>
      ) : null}

      {loading ? <AskMikeAdminLoading label="Loading users" /> : null}
      {!loading && users.length === 0 ? (
        <AskMikeAdminEmptyState
          title="No users match"
          body="Try a different search or filter, or create a user to give them tenant memberships and roles."
          action={
            <Link
              href={ADMIN_USERS_NEW_HREF}
              className="px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90"
            >
              Create user
            </Link>
          }
        />
      ) : null}

      {!loading && users.length ? (
      <section className="card-shell overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-m-text-muted border-b border-m-border">
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Tenants</th>
                <th className="px-4 py-3 font-medium">Roles</th>
                <th className="px-4 py-3 font-medium text-right">Open</th>
              </tr>
            </thead>
            <tbody>
              {users.map(function (u) {
                const tenantNames = u.memberships
                  .map(function (m) {
                    return tenantUiLabel(m);
                  })
                  .join(", ");
                return (
                  <tr key={u.id} className="border-b border-m-border last:border-0">
                    <td className="px-4 py-3">
                      <Link href={adminUserHref(u.id)} className="font-medium text-white hover:text-m-accent">
                        {u.username}
                      </Link>
                      {u.isMaster ? (
                        <span className="ml-2 text-[11px] uppercase tracking-wide text-m-accent">master</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-m-text-muted">{u.email || "—"}</td>
                    <td className="px-4 py-3 text-m-text-muted">{u.active ? "Active" : "Inactive"}</td>
                    <td className="px-4 py-3 text-m-text-muted">
                      {tenantNames || (u.isMaster ? "All tenants" : "None")}
                    </td>
                    <td className="px-4 py-3 text-m-text-muted">
                      {u.roleLabels && u.roleLabels.length ? u.roleLabels.join(" · ") : u.isMaster ? "Master login" : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={adminUserHref(u.id)} className="text-xs text-m-accent hover:underline">
                        Detail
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
