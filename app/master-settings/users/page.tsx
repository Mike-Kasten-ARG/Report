"use client";

import { FormEvent, useEffect, useState } from "react";
import { generatePassword } from "../../lib/auth/generatePassword";
import {
  DEFAULT_MEMBERSHIP_ROLE,
  MEMBERSHIP_ROLE_LABELS,
  MEMBERSHIP_ROLES,
  type MembershipRole,
} from "../../lib/auth/roles";

type TenantOpt = { id: string; name: string; companyTag: string };
type Membership = { tenantId: string; tenantName: string; tenantCompanyTag: string; role: string };
type UserRow = {
  id: string;
  username: string;
  active: boolean;
  memberships: Membership[];
};

function roleLabel(role: string) {
  if (role in MEMBERSHIP_ROLE_LABELS) {
    return MEMBERSHIP_ROLE_LABELS[role as MembershipRole];
  }
  return role;
}

async function copyText(value: string) {
  if (!value) return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

function PasswordField(props: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function onGenerate() {
    const next = generatePassword();
    props.onChange(next);
    setCopied(false);
  }

  async function onCopy() {
    const ok = await copyText(props.value);
    if (ok) {
      setCopied(true);
      window.setTimeout(function () {
        setCopied(false);
      }, 1500);
    }
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          id={props.id}
          type="text"
          autoComplete="new-password"
          value={props.value}
          onChange={function (e) {
            props.onChange(e.target.value);
            setCopied(false);
          }}
          disabled={props.disabled}
          className="flex-1 bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent disabled:opacity-50"
        />
        <button
          type="button"
          onClick={onGenerate}
          disabled={props.disabled}
          className="shrink-0 px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
        >
          Generate password
        </button>
        <button
          type="button"
          onClick={onCopy}
          disabled={props.disabled || !props.value}
          className="shrink-0 px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

export default function UserMasterPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [role, setRole] = useState<MembershipRole>(DEFAULT_MEMBERSHIP_ROLE);
  const [resetPasswords, setResetPasswords] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function reload() {
    const res = await fetch("/api/master-settings/users");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load users");
    setUsers(Array.isArray(data.users) ? data.users : []);
    const tenantList: TenantOpt[] = Array.isArray(data.tenants) ? data.tenants : [];
    setTenants(tenantList);
    setTenantId(function (current) {
      if (current) {
        for (let i = 0; i < tenantList.length; i++) {
          if (tenantList[i].id === current) return current;
        }
      }
      return tenantList.length === 1 ? tenantList[0].id : current;
    });
  }

  useEffect(function () {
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
    if (!tenantId) {
      setError("Tenant is required.");
      return;
    }
    if (!username.trim()) {
      setError("Username is required.");
      return;
    }
    if (!password) {
      setError("Password is required.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/master-settings/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password: password,
          tenantId: tenantId,
          role: role,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Create failed");
      setUsername("");
      setPassword("");
      setRole(DEFAULT_MEMBERSHIP_ROLE);
      setNotice("User created. They can sign in with this username and password for that tenant only.");
      await reload();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Create failed");
    }
    setPending(false);
  }

  async function patchUser(body: Record<string, unknown>, success: string) {
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch("/api/master-settings/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setNotice(success);
      await reload();
      setPending(false);
      return true;
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Update failed");
      setPending(false);
      return false;
    }
  }

  return (
    <div className="max-w-5xl">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Master Settings</p>
      <h1 className="text-2xl font-bold text-white mb-1">User Master</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Create tenant end users. Each user is assigned one tenant and a membership role. Chart-level
        permissions will be added later.
      </p>
      {error ? (
        <p className="mb-4 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? <p className="mb-4 text-sm text-emerald-300">{notice}</p> : null}

      <form onSubmit={onCreate} className="bg-m-card border border-m-border rounded-lg p-4 mb-8">
        <h2 className="text-sm font-semibold text-white mb-3">Create user</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="user-master-tenant" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Tenant
            </label>
            <select
              id="user-master-tenant"
              required
              value={tenantId}
              onChange={function (e) {
                setTenantId(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="">Select tenant</option>
              {tenants.map(function (t) {
                return (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.companyTag}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label htmlFor="user-master-username" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Username
            </label>
            <input
              id="user-master-username"
              value={username}
              autoComplete="off"
              onChange={function (e) {
                setUsername(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="user-master-password" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Password
            </label>
            <PasswordField id="user-master-password" value={password} onChange={setPassword} disabled={pending} />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="user-master-role" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Permission / role
            </label>
            <select
              id="user-master-role"
              value={role}
              onChange={function (e) {
                setRole(e.target.value as MembershipRole);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              {MEMBERSHIP_ROLES.map(function (r) {
                return (
                  <option key={r} value={r}>
                    {MEMBERSHIP_ROLE_LABELS[r]}
                  </option>
                );
              })}
            </select>
            <p className="mt-2 text-xs text-m-text-muted">
              Saved on the tenant membership now. Chart-level permissions are not used yet — this
              select is ready for that later.
            </p>
          </div>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="mt-4 px-3 py-2 rounded bg-m-accent text-white text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          Create user
        </button>
      </form>

      <h2 className="text-sm font-semibold text-white mb-3">End users</h2>
      {loading ? <p className="text-sm text-m-text-muted">Loading…</p> : null}
      {!loading && users.length === 0 ? (
        <p className="text-sm text-m-text-muted">No tenant users yet.</p>
      ) : null}
      <div className="space-y-3">
        {users.map(function (u) {
          const resetValue = resetPasswords[u.id] || "";
          return (
            <div key={u.id} className="bg-m-card border border-m-border rounded-lg p-4">
              <div className="flex flex-wrap items-center gap-3 mb-2">
                <span className="font-medium text-white">{u.username}</span>
                <span className="text-xs text-m-text-muted">{u.active ? "active" : "inactive"}</span>
              </div>
              <p className="text-xs text-m-text-muted mb-3">
                {u.memberships.length
                  ? u.memberships
                      .map(function (m) {
                        return m.tenantName + " · " + m.tenantCompanyTag + " · " + roleLabel(m.role);
                      })
                      .join(" · ")
                  : "No tenant membership"}
              </p>
              <div className="flex flex-wrap items-end gap-2 mb-3">
                <div className="flex-1 min-w-[16rem]">
                  <label
                    htmlFor={"reset-pw-" + u.id}
                    className="block text-xs uppercase tracking-wide text-m-text-muted mb-1"
                  >
                    Reset password
                  </label>
                  <PasswordField
                    id={"reset-pw-" + u.id}
                    value={resetValue}
                    disabled={pending}
                    onChange={function (value) {
                      setResetPasswords(function (prev) {
                        const next = Object.assign({}, prev);
                        next[u.id] = value;
                        return next;
                      });
                    }}
                  />
                </div>
                <button
                  type="button"
                  disabled={pending || !resetValue}
                  onClick={function () {
                    patchUser({ userId: u.id, password: resetValue }, "Password updated for " + u.username + ".").then(
                      function (ok) {
                        if (!ok) return;
                        setResetPasswords(function (prev) {
                          const next = Object.assign({}, prev);
                          next[u.id] = "";
                          return next;
                        });
                      }
                    );
                  }}
                  className="px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
                >
                  Set password
                </button>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={function () {
                  patchUser(
                    { userId: u.id, active: !u.active },
                    u.active ? u.username + " deactivated." : u.username + " reactivated."
                  );
                }}
                className="px-3 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
              >
                {u.active ? "Deactivate" : "Reactivate"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
