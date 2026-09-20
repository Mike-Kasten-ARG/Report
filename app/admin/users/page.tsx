"use client";

import { FormEvent, useEffect, useState } from "react";
import AskMikeAdminEmptyState from "../../components/admin/AskMikeAdminEmptyState";
import AskMikeAdminErrorState from "../../components/admin/AskMikeAdminErrorState";
import AskMikeAdminLoading from "../../components/admin/AskMikeAdminLoading";
import { tenantUiLabel } from "../../lib/auth/tenantFilter";

type TenantOpt = { id: string; name: string; companyTag: string };
type Membership = { tenantId: string; tenantName: string; tenantCompanyTag: string };
type UserRow = {
  id: string;
  username: string;
  active: boolean;
  isMaster: boolean;
  memberships: Membership[];
};

function hasId(ids: string[], id: string) {
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] === id) return true;
  }
  return false;
}

function toggleId(ids: string[], id: string) {
  if (hasId(ids, id)) {
    const out: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] !== id) out.push(ids[i]);
    }
    return out;
  }
  const out = ids.slice();
  out.push(id);
  return out;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isMaster, setIsMaster] = useState(false);
  const [createTenantIds, setCreateTenantIds] = useState<string[]>([]);
  const [editIds, setEditIds] = useState<Record<string, string[]>>({});
  const [pending, setPending] = useState(false);

  async function reload() {
    const res = await fetch("/api/admin/users");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load users");
    setUsers(Array.isArray(data.users) ? data.users : []);
    setTenants(Array.isArray(data.tenants) ? data.tenants : []);
    const next: Record<string, string[]> = {};
    const list: UserRow[] = Array.isArray(data.users) ? data.users : [];
    for (let i = 0; i < list.length; i++) {
      const ids: string[] = [];
      const mems = list[i].memberships || [];
      for (let j = 0; j < mems.length; j++) ids.push(mems[j].tenantId);
      next[list[i].id] = ids;
    }
    setEditIds(next);
  }

  useEffect(() => {
    reload()
      .catch(function (e) {
        setError(e && e.message ? String(e.message) : "Failed to load users");
      })
      .finally(function () {
        setLoading(false);
      });
  }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!username.trim() || !password) {
      setError("Username and password are required.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password: password,
          isMaster: isMaster,
          tenantIds: createTenantIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Create failed");
      setUsername("");
      setPassword("");
      setIsMaster(false);
      setCreateTenantIds([]);
      setNotice("User created.");
      await reload();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Create failed");
    }
    setPending(false);
  }

  async function patchUser(body: Record<string, unknown>) {
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      await reload();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Update failed");
    }
    setPending(false);
  }

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-bold text-white mb-1">Users</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Master admin. One user can belong to multiple tenants. Login activates one tenant per session;
        the user can switch among assigned tenants.
      </p>
      {error ? (
        <div className="mb-4">
          <AskMikeAdminErrorState error={error} />
        </div>
      ) : null}
      {notice ? <p className="mb-4 text-sm text-emerald-300">{notice}</p> : null}

      <form onSubmit={onCreate} className="bg-m-card border border-m-border rounded-lg p-4 mb-8">
        <h2 className="text-sm font-semibold text-white mb-3">Create user</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">Username</label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            />
          </div>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-white">
          <input type="checkbox" checked={isMaster} onChange={(e) => setIsMaster(e.target.checked)} />
          Master
        </label>
        <p className="text-xs text-m-text-muted mt-3 mb-2">Memberships</p>
        <div className="flex flex-wrap gap-2 mb-4">
          {tenants.map(function (t) {
            const on = hasId(createTenantIds, t.id);
            return (
              <button
                type="button"
                key={t.id}
                onClick={function () {
                  setCreateTenantIds(toggleId(createTenantIds, t.id));
                }}
                className={`px-2 py-1 rounded text-xs border ${
                  on ? "border-m-accent bg-m-dark text-white" : "border-m-border text-m-text-muted"
                }`}
              >
                {tenantUiLabel(t)}
              </button>
            );
          })}
        </div>
        <button
          type="submit"
          disabled={pending}
          className="px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          Create
        </button>
      </form>

      {loading ? <AskMikeAdminLoading label="Loading users" /> : null}
      {!loading && !error && users.length === 0 ? (
        <AskMikeAdminEmptyState
          title="No users yet"
          body="Create a user to give them tenant memberships. Master logins stay limited to Auth.js Master."
        />
      ) : null}
      <div className="space-y-3">
        {users.map(function (u) {
          const seededMaster = u.username.toLowerCase() === "master";
          const ids = editIds[u.id] || [];
          return (
            <div key={u.id} className="bg-m-card border border-m-border rounded-lg p-4">
              <div className="flex flex-wrap items-center gap-3 mb-2">
                <span className="font-medium text-white">{u.username}</span>
                <span className="text-xs text-m-text-muted">{u.active ? "active" : "inactive"}</span>
                {u.isMaster ? <span className="text-xs text-m-accent">master</span> : null}
              </div>
              <p className="text-xs text-m-text-muted mb-2">
                Tenants:{" "}
                {u.memberships.length
                  ? u.memberships
                      .map(function (m) {
                        return tenantUiLabel(m);
                      })
                      .join(", ")
                  : "none"}
              </p>
              <div className="flex flex-wrap gap-2 mb-3">
                {tenants.map(function (t) {
                  const on = hasId(ids, t.id);
                  return (
                    <button
                      type="button"
                      key={t.id}
                      onClick={function () {
                        setEditIds(function (prev) {
                          const next = Object.assign({}, prev);
                          next[u.id] = toggleId(prev[u.id] || [], t.id);
                          return next;
                        });
                      }}
                      className={`px-2 py-1 rounded text-xs border ${
                        on ? "border-m-accent bg-m-dark text-white" : "border-m-border text-m-text-muted"
                      }`}
                    >
                      {tenantUiLabel(t)}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={function () {
                    patchUser({ userId: u.id, tenantIds: ids });
                  }}
                  className="px-3 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
                >
                  Save memberships
                </button>
                {seededMaster ? (
                  <span className="text-xs text-m-text-muted self-center">Seeded master cannot be deactivated or have its password reset here.</span>
                ) : (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={function () {
                      patchUser({ userId: u.id, active: !u.active });
                    }}
                    className="px-3 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
                  >
                    {u.active ? "Deactivate" : "Reactivate"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
