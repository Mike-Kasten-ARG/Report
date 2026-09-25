"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { tenantUiLabel } from "../../lib/auth/tenantFilter";
import { CRM_USER_ROLES, type CrmUserRole } from "../../lib/auth/crmRoles";

type TenantOpt = { id: string; name: string; companyTag: string };
type Mapping = { userId: string; slsman: string; role: CrmUserRole };
type SlsmanOpt = { slsman: string; name: string };
type UserRow = {
  id: string;
  username: string;
  active: boolean;
  isMaster: boolean;
  book: string;
  mappings: Mapping[];
};

function hasCode(codes: string[], code: string) {
  const needle = code.trim().toLowerCase();
  for (let i = 0; i < codes.length; i++) {
    if (codes[i].trim().toLowerCase() === needle) return true;
  }
  return false;
}

function toggleCode(codes: string[], code: string) {
  if (hasCode(codes, code)) {
    const out: string[] = [];
    for (let i = 0; i < codes.length; i++) {
      if (codes[i].trim().toLowerCase() !== code.trim().toLowerCase()) out.push(codes[i]);
    }
    return out;
  }
  const out = codes.slice();
  out.push(code);
  return out;
}

function roleLabel(role: string) {
  if (role === "master") return "Master";
  if (role === "manager") return "Manager";
  return "Salesperson";
}

export default function CrmSalesmanAdminPage() {
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [users, setUsers] = useState<UserRow[]>([]);
  const [available, setAvailable] = useState<SlsmanOpt[]>([]);
  const [empty, setEmpty] = useState(false);
  const [setupError, setSetupError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [createUserId, setCreateUserId] = useState("");
  const [createRole, setCreateRole] = useState<CrmUserRole>("salesperson");
  const [createCodes, setCreateCodes] = useState<string[]>([]);
  const [editRole, setEditRole] = useState<Record<string, CrmUserRole>>({});
  const [editCodes, setEditCodes] = useState<Record<string, string[]>>({});

  async function reload(nextTenantId?: string) {
    const wanted = (nextTenantId != null ? nextTenantId : tenantId).trim();
    const res = await fetch("/api/master-settings/crm-salesman" + (wanted ? "?tenantId=" + encodeURIComponent(wanted) : ""));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load CRM salesman mappings");
    const list: TenantOpt[] = Array.isArray(data.tenants) ? data.tenants : [];
    setTenants(list);
    const selected = data.tenant && data.tenant.id ? String(data.tenant.id) : wanted || (list[0] ? list[0].id : "");
    setTenantId(selected);
    const nextUsers: UserRow[] = Array.isArray(data.users) ? data.users : [];
    setUsers(nextUsers);
    setAvailable(Array.isArray(data.availableSlsman) ? data.availableSlsman : []);
    setEmpty(!!data.empty);
    setSetupError(data.setupError ? String(data.setupError) : "");
    const roles: Record<string, CrmUserRole> = {};
    const codes: Record<string, string[]> = {};
    for (let i = 0; i < nextUsers.length; i++) {
      const user = nextUsers[i];
      const mapped = user.mappings || [];
      let role: CrmUserRole = "salesperson";
      const sls: string[] = [];
      for (let j = 0; j < mapped.length; j++) {
        if (mapped[j].role === "master") role = "master";
        else if (mapped[j].role === "manager" && role !== "master") role = "manager";
        if (mapped[j].slsman && mapped[j].slsman !== "*") sls.push(mapped[j].slsman);
      }
      if (user.isMaster && !mapped.length) role = "master";
      roles[user.id] = role;
      codes[user.id] = sls;
    }
    setEditRole(roles);
    setEditCodes(codes);
  }

  useEffect(() => {
    reload()
      .catch(function (e) {
        setError(e && e.message ? String(e.message) : "Failed to load CRM salesman mappings");
      })
      .finally(function () {
        setLoading(false);
      });
    // Initial load uses session tenant from the API.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function send(method: string, body: Record<string, unknown>, okMessage: string) {
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch("/api/master-settings/crm-salesman", {
        method: method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({ tenantId: tenantId }, body)),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setNotice(okMessage);
      await reload(tenantId);
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Save failed");
    }
    setPending(false);
  }

  function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!createUserId) {
      setError("Pick a user.");
      return;
    }
    send(
      "POST",
      { userId: createUserId, role: createRole, slsmanCodes: createCodes },
      "Mapping saved."
    ).then(function () {
      setCreateCodes([]);
    });
  }

  const selectedTenant = tenants.filter(function (t) {
    return t.id === tenantId;
  })[0];

  return (
    <div className="max-w-5xl">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Master Settings</p>
      <h1 className="text-2xl font-bold text-white mb-1">CRM salesman</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Assign Inform <span className="text-white">slsman</span> codes to CRM users in{" "}
        <span className="text-white">public.crm_user_salesman</span>. Master sees all (
        <span className="text-white">*</span>). Manager sees the full tenant book — there is no
        manager→reps map. Salesperson is scoped from{" "}
        <span className="text-white">nte_so_h.slsman</span>.         Codes are loaded from existing Inform/NTE
        reads; nothing here invents a salesman code. Coaching and the leaderboard
        roll every Inform code on one user into one salesperson. Extra aliases
        (tenant yb: yb / CT / H) are seeded in{" "}
        <span className="text-white">app/lib/crm/salespersonIdentity.ts</span> — no
        second identity table. Users are created in{" "}
        <Link href="/admin/users" className="text-m-accent hover:underline">
          User Master
        </Link>
        . Per-user CRM access is on{" "}
        <Link href="/admin/crm-users" className="text-m-accent hover:underline">
          CRM User Master
        </Link>
        .
      </p>
      {error ? (
        <p className="mb-4 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? <p className="mb-4 text-sm text-emerald-300">{notice}</p> : null}
      {setupError ? (
        <p className="mb-4 text-sm text-amber-200" role="status">
          {setupError}
        </p>
      ) : null}

      <div className="bg-m-card border border-m-border rounded-lg p-4 mb-6">
        <label htmlFor="crm-slsman-tenant" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
          Tenant
        </label>
        <select
          id="crm-slsman-tenant"
          value={tenantId}
          onChange={function (e) {
            const next = e.target.value;
            setLoading(true);
            reload(next)
              .catch(function (err) {
                setError(err && err.message ? String(err.message) : "Failed to load tenant");
              })
              .finally(function () {
                setLoading(false);
              });
          }}
          className="w-full md:w-80 bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
        >
          {tenants.length ? null : <option value="">No tenants</option>}
          {tenants.map(function (t) {
            return (
              <option key={t.id} value={t.id}>
                {tenantUiLabel(t)}
              </option>
            );
          })}
        </select>
        <p className="mt-2 text-xs text-m-text-muted">
          Available Inform codes
          {selectedTenant ? " for " + tenantUiLabel(selectedTenant) : ""}:{" "}
          {available.length
            ? available
                .map(function (row) {
                  return row.name ? row.slsman + " (" + row.name + ")" : row.slsman;
                })
                .join(", ")
            : "none on nte_so_h / nte_invoice_h"}
        </p>
      </div>

      {empty && !setupError ? (
        <div className="bg-m-card border border-m-border rounded-lg p-4 mb-6">
          <h2 className="text-sm font-semibold text-white mb-2">Seed empty tenant</h2>
          <p className="text-xs text-m-text-muted mb-3">
            No <span className="text-white">crm_user_salesman</span> rows for this tenant. Seed only
            writes <span className="text-white">slsman='*'</span> / role=master for existing master
            users. Salespeople stay unassigned until you pick a live Inform code.
          </p>
          <button
            type="button"
            disabled={pending || loading}
            onClick={function () {
              send("POST", { seed: true }, "Seeded master wildcards.");
            }}
            className="px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            Seed master mappings
          </button>
        </div>
      ) : null}

      <form onSubmit={onCreate} className="bg-m-card border border-m-border rounded-lg p-4 mb-8">
        <h2 className="text-sm font-semibold text-white mb-3">Add / replace mapping</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="crm-slsman-user" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              User
            </label>
            <select
              id="crm-slsman-user"
              value={createUserId}
              onChange={function (e) {
                setCreateUserId(e.target.value);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              <option value="">Select user</option>
              {users.map(function (u) {
                return (
                  <option key={u.id} value={u.id}>
                    {u.username}
                    {u.isMaster ? " (master login)" : ""}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label htmlFor="crm-slsman-role" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              CRM role
            </label>
            <select
              id="crm-slsman-role"
              value={createRole}
              onChange={function (e) {
                setCreateRole(e.target.value as CrmUserRole);
              }}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
            >
              {CRM_USER_ROLES.map(function (role) {
                return (
                  <option key={role} value={role}>
                    {roleLabel(role)}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
        {createRole === "master" ? (
          <p className="mt-3 text-xs text-m-text-muted">Stores slsman=* · full tenant book.</p>
        ) : createRole === "manager" ? (
          <p className="mt-3 text-xs text-m-text-muted">
            Manager sees every salesman / the full tenant. A stored Inform code is kept only because
            the table keys on slsman — it does not limit the book.
          </p>
        ) : (
          <div className="mt-3">
            <p className="text-xs uppercase tracking-wide text-m-text-muted mb-2">Inform slsman</p>
            <div className="flex flex-wrap gap-2">
              {available.map(function (row) {
                const on = hasCode(createCodes, row.slsman);
                return (
                  <button
                    type="button"
                    key={row.slsman}
                    onClick={function () {
                      setCreateCodes(toggleCode(createCodes, row.slsman));
                    }}
                    className={`px-2 py-1 rounded text-xs border ${
                      on ? "border-m-accent bg-m-dark text-white" : "border-m-border text-m-text-muted"
                    }`}
                  >
                    {row.slsman}
                    {row.name ? " · " + row.name : ""}
                  </button>
                );
              })}
              {available.length ? null : (
                <span className="text-xs text-m-text-muted">No Inform codes found for this tenant.</span>
              )}
            </div>
          </div>
        )}
        <button
          type="submit"
          disabled={pending || !createUserId}
          className="mt-4 px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          Save mapping
        </button>
      </form>

      {loading ? <p className="text-sm text-m-text-muted">Loading…</p> : null}
      <div className="space-y-3">
        {users.map(function (u) {
          const role = editRole[u.id] || "salesperson";
          const codes = editCodes[u.id] || [];
          return (
            <div key={u.id} className="bg-m-card border border-m-border rounded-lg p-4">
              <div className="flex flex-wrap items-center gap-3 mb-1">
                <span className="font-medium text-white">{u.username}</span>
                <span className="text-xs text-m-text-muted">{u.active ? "active" : "inactive"}</span>
                {u.isMaster ? <span className="text-xs text-m-accent">master login</span> : null}
              </div>
              <p className="text-xs text-m-text-muted mb-3">{u.book}</p>
              <div className="grid gap-3 md:grid-cols-2 mb-3">
                <div>
                  <label className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">CRM role</label>
                  <select
                    value={role}
                    onChange={function (e) {
                      const next = e.target.value as CrmUserRole;
                      setEditRole(function (prev) {
                        const copy = Object.assign({}, prev);
                        copy[u.id] = next;
                        return copy;
                      });
                    }}
                    className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
                  >
                    {CRM_USER_ROLES.map(function (opt) {
                      return (
                        <option key={opt} value={opt}>
                          {roleLabel(opt)}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <p className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">Assigned slsman</p>
                  <p className="text-sm text-white">
                    {u.mappings.length
                      ? u.mappings
                          .map(function (m) {
                            return m.slsman + " (" + roleLabel(m.role) + ")";
                          })
                          .join(", ")
                      : "none"}
                  </p>
                </div>
              </div>
              {role === "salesperson" ? (
                <div className="flex flex-wrap gap-2 mb-3">
                  {available.map(function (row) {
                    const on = hasCode(codes, row.slsman);
                    return (
                      <button
                        type="button"
                        key={row.slsman}
                        onClick={function () {
                          setEditCodes(function (prev) {
                            const next = Object.assign({}, prev);
                            next[u.id] = toggleCode(prev[u.id] || [], row.slsman);
                            return next;
                          });
                        }}
                        className={`px-2 py-1 rounded text-xs border ${
                          on ? "border-m-accent bg-m-dark text-white" : "border-m-border text-m-text-muted"
                        }`}
                      >
                        {row.slsman}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-m-text-muted mb-3">
                  {role === "master"
                    ? "Save stores slsman=* and opens the full tenant book."
                    : "Save stores one live Inform code as the table key. The manager book stays the full tenant."}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={function () {
                    send(
                      "POST",
                      { userId: u.id, role: role, slsmanCodes: codes },
                      "Updated " + u.username + "."
                    );
                  }}
                  className="px-3 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
                >
                  Save
                </button>
                {u.mappings.map(function (m) {
                  return (
                    <button
                      type="button"
                      key={m.slsman}
                      disabled={pending}
                      onClick={function () {
                        send(
                          "DELETE",
                          { userId: u.id, slsman: m.slsman },
                          "Removed " + m.slsman + " from " + u.username + "."
                        );
                      }}
                      className="px-3 py-1.5 rounded border border-m-border text-xs text-m-text-muted hover:border-red-400 hover:text-red-200 disabled:opacity-50"
                    >
                      Remove {m.slsman}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {!loading && !users.length ? (
          <p className="text-sm text-m-text-muted">No users for this tenant yet.</p>
        ) : null}
      </div>
    </div>
  );
}
