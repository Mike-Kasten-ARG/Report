"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { generatePassword } from "../../lib/auth/generatePassword";
import {
  DEFAULT_MEMBERSHIP_ROLE,
  MEMBERSHIP_ROLE_LABELS,
  MEMBERSHIP_ROLES,
  type MembershipRole,
} from "../../lib/auth/roles";
import { tenantUiLabel } from "../../lib/auth/tenantFilter";
import { GRANTABLE_TAB_IDS, GRANTABLE_TABS } from "../../lib/nav/tabs";

type TenantOpt = { id: string; name: string; companyTag: string };
type Membership = {
  tenantId: string;
  tenantName: string;
  tenantCompanyTag: string;
  role: string;
  allowedTabs: string[];
};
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

function tabEditKey(userId: string, tenantId: string) {
  return userId + ":" + tenantId;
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

function TabAccessGrid(props: {
  idPrefix: string;
  selected: string[];
  disabled?: boolean;
  onChange: (next: string[]) => void;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <p className="text-xs uppercase tracking-wide text-m-text-muted">Main tab access</p>
        <button
          type="button"
          disabled={props.disabled}
          onClick={function () {
            props.onChange(GRANTABLE_TAB_IDS.slice());
          }}
          className="px-2 py-0.5 rounded border border-m-border text-[11px] text-white hover:border-m-accent disabled:opacity-50"
        >
          Select all
        </button>
        <button
          type="button"
          disabled={props.disabled}
          onClick={function () {
            props.onChange([]);
          }}
          className="px-2 py-0.5 rounded border border-m-border text-[11px] text-white hover:border-m-accent disabled:opacity-50"
        >
          Clear
        </button>
      </div>
      <div className="grid gap-1 sm:grid-cols-2">
        {GRANTABLE_TABS.map(function (tab) {
          const inputId = props.idPrefix + "-" + tab.id;
          const on = hasId(props.selected, tab.id);
          return (
            <label key={tab.id} htmlFor={inputId} className="flex items-center gap-2 text-sm text-white py-0.5">
              <input
                id={inputId}
                type="checkbox"
                checked={on}
                disabled={props.disabled}
                onChange={function () {
                  props.onChange(toggleId(props.selected, tab.id));
                }}
              />
              <span>{tab.name}</span>
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-m-text-muted">
        Master users always have every tab, including User Master. Denied tabs are hidden in the sidebar and
        blocked at the route. The user must sign in again (or switch tenant) after a save for the session to
        pick up changes.
      </p>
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
  const [createTenantIds, setCreateTenantIds] = useState<string[]>([]);
  const [role, setRole] = useState<MembershipRole>(DEFAULT_MEMBERSHIP_ROLE);
  const [createTabs, setCreateTabs] = useState<string[]>(GRANTABLE_TAB_IDS.slice());
  const [editTabs, setEditTabs] = useState<Record<string, string[]>>({});
  const [editTenantIds, setEditTenantIds] = useState<Record<string, string[]>>({});
  const [resetPasswords, setResetPasswords] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function reload() {
    const res = await fetch("/api/master-settings/users");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load users");
    const list: UserRow[] = Array.isArray(data.users) ? data.users : [];
    setUsers(list);
    const tenantList: TenantOpt[] = Array.isArray(data.tenants) ? data.tenants : [];
    setTenants(tenantList);
    const allTenantIds: string[] = [];
    for (let i = 0; i < tenantList.length; i++) allTenantIds.push(tenantList[i].id);
    setCreateTenantIds(function (current) {
      if (current.length) {
        const kept: string[] = [];
        for (let i = 0; i < current.length; i++) {
          if (hasId(allTenantIds, current[i])) kept.push(current[i]);
        }
        return kept;
      }
      return tenantList.length === 1 ? [tenantList[0].id] : current;
    });
    const next: Record<string, string[]> = {};
    const nextTenants: Record<string, string[]> = {};
    for (let i = 0; i < list.length; i++) {
      const mems = list[i].memberships || [];
      const ids: string[] = [];
      for (let j = 0; j < mems.length; j++) {
        ids.push(mems[j].tenantId);
        next[tabEditKey(list[i].id, mems[j].tenantId)] = Array.isArray(mems[j].allowedTabs)
          ? mems[j].allowedTabs.slice()
          : GRANTABLE_TAB_IDS.slice();
      }
      nextTenants[list[i].id] = ids;
    }
    setEditTabs(next);
    setEditTenantIds(nextTenants);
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
    if (!createTenantIds.length) {
      setError("Select at least one tenant.");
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
          tenantIds: createTenantIds,
          role: role,
          allowedTabs: createTabs,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Create failed");
      setUsername("");
      setPassword("");
      setCreateTenantIds([]);
      setRole(DEFAULT_MEMBERSHIP_ROLE);
      setCreateTabs(GRANTABLE_TAB_IDS.slice());
      setNotice(
        "User created. They can sign in with this username and password and use any assigned tenant."
      );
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
        Create tenant end users. Attach one or more tenants (a user can belong to three tenants at once),
        a membership role, and main-tab access matching the live sidebar. Login activates one tenant per
        session; the user can switch among assigned tenants. Missing a company? Add it under{" "}
        <Link href="/master-settings/tenants" className="text-m-accent hover:underline">
          Tenants
        </Link>{" "}
        first. Assign Inform salesman codes for Ask Mike CRM under{" "}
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

      <form onSubmit={onCreate} className="bg-m-card border border-m-border rounded-lg p-4 mb-8">
        <h2 className="text-sm font-semibold text-white mb-3">Create user</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <p id="user-master-tenants-label" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Tenants
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="user-master-tenants-label">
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
            <p className="mt-2 text-xs text-m-text-muted">
              Select every tenant this user should access. Memberships are stored in public.memberships — no
              sync job.
            </p>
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
              Role is stored on the tenant membership. Main-tab checkboxes below are the access control for
              sidebar sections.
            </p>
          </div>
          <div className="md:col-span-2">
            <TabAccessGrid
              idPrefix="create-tabs"
              selected={createTabs}
              disabled={pending}
              onChange={setCreateTabs}
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="mt-4 px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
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
                        return tenantUiLabel(m) + " · " + roleLabel(m.role);
                      })
                      .join(" · ")
                  : "No tenant membership"}
              </p>
              <p className="text-xs uppercase tracking-wide text-m-text-muted mb-2">Memberships</p>
              <div className="flex flex-wrap gap-2 mb-3">
                {tenants.map(function (t) {
                  const ids = editTenantIds[u.id] || [];
                  const on = hasId(ids, t.id);
                  return (
                    <button
                      type="button"
                      key={t.id}
                      onClick={function () {
                        setEditTenantIds(function (prev) {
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
              <button
                type="button"
                disabled={pending}
                onClick={function () {
                  const ids = editTenantIds[u.id] || [];
                  if (!ids.length) {
                    setError("At least one tenant is required.");
                    return;
                  }
                  patchUser(
                    { userId: u.id, tenantIds: ids },
                    "Tenant memberships saved for " + u.username + "."
                  );
                }}
                className="mb-4 px-3 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
              >
                Save memberships
              </button>
              {u.memberships.map(function (m) {
                const key = tabEditKey(u.id, m.tenantId);
                const selected = editTabs[key] || m.allowedTabs || [];
                return (
                  <div key={m.tenantId} className="mb-4 border border-m-border rounded-md p-3">
                    {u.memberships.length > 1 ? (
                      <p className="text-xs text-m-text-muted mb-2">
                        {tenantUiLabel(m)}
                      </p>
                    ) : null}
                    <TabAccessGrid
                      idPrefix={"tabs-" + u.id + "-" + m.tenantId}
                      selected={selected}
                      disabled={pending}
                      onChange={function (next) {
                        setEditTabs(function (prev) {
                          const copy = Object.assign({}, prev);
                          copy[key] = next;
                          return copy;
                        });
                      }}
                    />
                    <button
                      type="button"
                      disabled={pending}
                      onClick={function () {
                        patchUser(
                          { userId: u.id, tenantId: m.tenantId, allowedTabs: selected },
                          "Tab access saved for " + u.username + "."
                        );
                      }}
                      className="mt-3 px-3 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
                    >
                      Save tab access
                    </button>
                  </div>
                );
              })}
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
