"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ADMIN_API_USERS, ADMIN_USERS_HREF, adminUserApiHref, adminUserHref } from "../../lib/admin/routes";
import {
  DEFAULT_MEMBERSHIP_ROLE,
  MEMBERSHIP_ROLES,
  type MembershipRole,
} from "../../lib/auth/roles";
import {
  DEFAULT_TENANT_USER_TYPE,
  TENANT_USER_TYPE_LABELS,
  TENANT_USER_TYPES,
  membershipRoleForUserType,
  parseTenantUserType,
  type TenantUserType,
} from "../../lib/auth/userTypes";
import { CRM_USER_ROLES, type CrmUserRole } from "../../lib/auth/crmRoles";
import { tenantUiLabel } from "../../lib/auth/tenantFilter";
import { GRANTABLE_TAB_IDS } from "../../lib/nav/tabs";
import { isSeededMasterUsername } from "../../lib/admin/userMaster";
import AskMikeAdminErrorState from "./AskMikeAdminErrorState";
import AskMikeAdminPageHeader from "./AskMikeAdminPageHeader";
import UserPasswordField from "./UserPasswordField";
import UserTabAccessGrid from "./UserTabAccessGrid";

type TenantOpt = { id: string; name: string; companyTag: string };
type Membership = {
  tenantId: string;
  tenantName: string;
  tenantCompanyTag: string;
  role: string;
  allowedTabs: string[];
  userType?: string;
  slsmanCodes?: string[];
};
type CrmBook = {
  tenantId: string;
  tenantName: string;
  tenantCompanyTag: string;
  book: string;
  role: string | null;
  slsmanCodes: string[];
  availableSlsman: { slsman: string; name: string }[];
  setupError: string | null;
};
type UserDetail = {
  id: string;
  username: string;
  active: boolean;
  isMaster: boolean;
  seededMaster?: boolean;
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
  return ids.concat([id]);
}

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
  return codes.concat([code]);
}

export default function UserMasterEditor(props: {
  mode: "create" | "edit";
  user?: UserDetail | null;
  tenants: TenantOpt[];
  crmBooks?: CrmBook[];
  crmSetupError?: string | null;
  availableSlsmanByTenant?: Record<string, { slsman: string; name: string }[]>;
}) {
  const router = useRouter();
  const user = props.user || null;
  const seeded = !!(user && (user.seededMaster || isSeededMasterUsername(user.username)));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [username, setUsername] = useState(user ? user.username : "");
  const [password, setPassword] = useState("");
  const [isMaster, setIsMaster] = useState(!!(user && user.isMaster));
  const [active, setActive] = useState(user ? user.active : true);
  const [tenantIds, setTenantIds] = useState<string[]>(function () {
    if (!user) return [];
    const ids: string[] = [];
    for (let i = 0; i < user.memberships.length; i++) ids.push(user.memberships[i].tenantId);
    return ids;
  });
  const [rolesByTenant, setRolesByTenant] = useState<Record<string, MembershipRole>>(function () {
    const next: Record<string, MembershipRole> = {};
    if (!user) return next;
    for (let i = 0; i < user.memberships.length; i++) {
      const role = user.memberships[i].role;
      next[user.memberships[i].tenantId] = (
        MEMBERSHIP_ROLES.indexOf(role as MembershipRole) >= 0 ? role : DEFAULT_MEMBERSHIP_ROLE
      ) as MembershipRole;
    }
    return next;
  });
  const [tabsByTenant, setTabsByTenant] = useState<Record<string, string[]>>(function () {
    const next: Record<string, string[]> = {};
    if (!user) return next;
    for (let i = 0; i < user.memberships.length; i++) {
      next[user.memberships[i].tenantId] = Array.isArray(user.memberships[i].allowedTabs)
        ? user.memberships[i].allowedTabs.slice()
        : GRANTABLE_TAB_IDS.slice();
    }
    return next;
  });
  const [userTypesByTenant, setUserTypesByTenant] = useState<Record<string, TenantUserType>>(function () {
    const next: Record<string, TenantUserType> = {};
    if (!user) return next;
    for (let i = 0; i < user.memberships.length; i++) {
      next[user.memberships[i].tenantId] = parseTenantUserType(user.memberships[i].userType);
    }
    return next;
  });
  const [slsmanByTenant, setSlsmanByTenant] = useState<Record<string, string[]>>(function () {
    const next: Record<string, string[]> = {};
    if (!user) return next;
    for (let i = 0; i < user.memberships.length; i++) {
      next[user.memberships[i].tenantId] = Array.isArray(user.memberships[i].slsmanCodes)
        ? user.memberships[i].slsmanCodes.slice()
        : [];
    }
    return next;
  });
  const [createRole, setCreateRole] = useState<MembershipRole>(DEFAULT_MEMBERSHIP_ROLE);
  const [createUserType, setCreateUserType] = useState<TenantUserType>(DEFAULT_TENANT_USER_TYPE);
  const [createTabs, setCreateTabs] = useState<string[]>(GRANTABLE_TAB_IDS.slice());
  const [crmRoleByTenant, setCrmRoleByTenant] = useState<Record<string, CrmUserRole>>(function () {
    const next: Record<string, CrmUserRole> = {};
    const books = props.crmBooks || [];
    for (let i = 0; i < books.length; i++) {
      const role = books[i].role;
      next[books[i].tenantId] = (
        role === "master" || role === "manager" || role === "salesperson" ? role : "salesperson"
      ) as CrmUserRole;
    }
    return next;
  });
  const [crmCodesByTenant, setCrmCodesByTenant] = useState<Record<string, string[]>>(function () {
    const next: Record<string, string[]> = {};
    const books = props.crmBooks || [];
    for (let i = 0; i < books.length; i++) next[books[i].tenantId] = books[i].slsmanCodes.slice();
    return next;
  });

  const selectedTenants = useMemo(function () {
    const out: TenantOpt[] = [];
    for (let i = 0; i < props.tenants.length; i++) {
      if (hasId(tenantIds, props.tenants[i].id)) out.push(props.tenants[i]);
    }
    return out;
  }, [props.tenants, tenantIds]);

  function roleFor(tenantId: string): MembershipRole {
    return rolesByTenant[tenantId] || createRole || DEFAULT_MEMBERSHIP_ROLE;
  }

  function userTypeFor(tenantId: string): TenantUserType {
    return userTypesByTenant[tenantId] || createUserType || DEFAULT_TENANT_USER_TYPE;
  }

  function slsmanFor(tenantId: string): string[] {
    return slsmanByTenant[tenantId] || [];
  }

  function availableCodesFor(tenantId: string): { slsman: string; name: string }[] {
    const fromProp = props.availableSlsmanByTenant && props.availableSlsmanByTenant[tenantId];
    if (fromProp && fromProp.length) return fromProp;
    const books = props.crmBooks || [];
    for (let i = 0; i < books.length; i++) {
      if (books[i].tenantId === tenantId) return books[i].availableSlsman || [];
    }
    return [];
  }

  function tabsFor(tenantId: string): string[] {
    return tabsByTenant[tenantId] || createTabs;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (props.mode === "create") {
      if (!username.trim()) {
        setError("Username is required.");
        return;
      }
      if (!password) {
        setError("Password is required.");
        return;
      }
      if (!isMaster && !tenantIds.length) {
        setError("Select at least one tenant, or mark the user Master.");
        return;
      }
    }
    setPending(true);
    try {
      if (props.mode === "create") {
        const memberships = tenantIds.map(function (tenantId) {
          const userType = userTypeFor(tenantId);
          return {
            tenantId: tenantId,
            role: membershipRoleForUserType(userType, roleFor(tenantId)),
            userType: userType,
            slsmanCodes: slsmanFor(tenantId),
            allowedTabs: tabsFor(tenantId),
          };
        });
        const res = await fetch(ADMIN_API_USERS, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: username.trim(),
            password: password,
            isMaster: isMaster,
            tenantIds: tenantIds,
            role: createRole,
            allowedTabs: createTabs,
            memberships: memberships,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Create failed");
        const id = data.user && data.user.id ? String(data.user.id) : "";
        setNotice("User created.");
        if (id) {
          router.push(adminUserHref(id));
          router.refresh();
          return;
        }
      } else if (user) {
        const memberships = tenantIds.map(function (tenantId) {
          const userType = userTypeFor(tenantId);
          return {
            tenantId: tenantId,
            role: membershipRoleForUserType(userType, roleFor(tenantId)),
            userType: userType,
            slsmanCodes: slsmanFor(tenantId),
            allowedTabs: tabsFor(tenantId),
          };
        });
        const res = await fetch(adminUserApiHref(user.id), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            isMaster: isMaster,
            active: active,
            password: password || undefined,
            memberships: memberships,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Update failed");
        setPassword("");
        setNotice("User saved.");
        router.refresh();
      }
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Save failed");
    }
    setPending(false);
  }

  async function saveCrm(tenantId: string) {
    if (!user) return;
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch(adminUserApiHref(user.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          crm: {
            tenantId: tenantId,
            role: crmRoleByTenant[tenantId] || "salesperson",
            slsmanCodes: crmCodesByTenant[tenantId] || [],
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "CRM save failed");
      setNotice("CRM book role saved.");
      router.refresh();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "CRM save failed");
    }
    setPending(false);
  }

  async function toggleActive() {
    if (!user) return;
    setError("");
    setNotice("");
    setPending(true);
    try {
      const next = !active;
      const res = await fetch(adminUserApiHref(user.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setActive(next);
      setNotice(next ? user.username + " reactivated." : user.username + " deactivated.");
      router.refresh();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "Update failed");
    }
    setPending(false);
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <AskMikeAdminPageHeader title={props.mode === "create" ? "Create user" : user ? user.username : "User"}>
            {props.mode === "create"
              ? "Create a login on public.users, attach tenant memberships and BI tab grants, then optionally assign the existing CRM book role."
              : "Edit identity, tenant memberships, BI tab grants, and CRM book role. Same stores as Master Settings — no parallel ACL."}
          </AskMikeAdminPageHeader>
        </div>
        <Link
          href={ADMIN_USERS_HREF}
          className="px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent"
        >
          Back to users
        </Link>
      </div>

      {error ? (
        <div className="mb-4">
          <AskMikeAdminErrorState error={error} />
        </div>
      ) : null}
      {notice ? <p className="mb-4 text-sm text-emerald-300">{notice}</p> : null}

      <form onSubmit={submit} className="space-y-5">
        <section className="card-shell">
          <div className="p-4 sm:p-5">
            <p className="card-shell-kicker">Identity</p>
            <div className="card-shell-title">Login</div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <label htmlFor="admin-user-username" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
                  Username
                </label>
                <input
                  id="admin-user-username"
                  value={username}
                  disabled={props.mode === "edit"}
                  autoComplete="off"
                  onChange={function (e) {
                    setUsername(e.target.value);
                  }}
                  className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent disabled:opacity-50"
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="admin-user-password" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
                  {props.mode === "create" ? "Password" : "Reset password"}
                </label>
                <UserPasswordField id="admin-user-password" value={password} onChange={setPassword} disabled={pending} />
              </div>
            </div>
            <label className="mt-4 flex items-center gap-2 text-sm text-white">
              <input
                type="checkbox"
                checked={isMaster}
                disabled={pending || seeded}
                onChange={function (e) {
                  setIsMaster(e.target.checked);
                }}
              />
              Master login (is_master) — bypasses tenant memberships and tab grants
            </label>
            {props.mode === "edit" ? (
              <p className="mt-2 text-xs text-m-text-muted">
                Status: {active ? "active" : "inactive"}
                {seeded ? " · seeded master cannot be deactivated or demoted here" : ""}
              </p>
            ) : null}
          </div>
        </section>

        <section className="card-shell">
          <div className="p-4 sm:p-5">
            <p className="card-shell-kicker">BI memberships</p>
            <div className="card-shell-title">Tenants and roles</div>
            <p className="mt-2 text-xs text-m-text-muted mb-3">
              User type is Tenant Admin or Salesman. Tab checkboxes stay the existing page-level
              grants. Salesman codes are Inform slsman values from nte_invoice_h.
            </p>
            {props.mode === "create" ? (
              <div className="mb-4">
                <label htmlFor="admin-user-default-type" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
                  Default user type
                </label>
                <select
                  id="admin-user-default-type"
                  value={createUserType}
                  onChange={function (e) {
                    setCreateUserType(e.target.value as TenantUserType);
                    setCreateRole(membershipRoleForUserType(e.target.value as TenantUserType) as MembershipRole);
                  }}
                  className="w-full max-w-sm bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent"
                >
                  {TENANT_USER_TYPES.map(function (r) {
                    return (
                      <option key={r} value={r}>
                        {TENANT_USER_TYPE_LABELS[r]}
                      </option>
                    );
                  })}
                </select>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2 mb-4">
              {props.tenants.map(function (t) {
                const on = hasId(tenantIds, t.id);
                return (
                  <button
                    type="button"
                    key={t.id}
                    onClick={function () {
                      setTenantIds(toggleId(tenantIds, t.id));
                      if (!on && !rolesByTenant[t.id]) {
                        setRolesByTenant(function (prev) {
                          const next = Object.assign({}, prev);
                          next[t.id] = membershipRoleForUserType(createUserType, createRole) as MembershipRole;
                          return next;
                        });
                        setUserTypesByTenant(function (prev) {
                          const next = Object.assign({}, prev);
                          next[t.id] = createUserType;
                          return next;
                        });
                        setTabsByTenant(function (prev) {
                          const next = Object.assign({}, prev);
                          next[t.id] = createTabs.slice();
                          return next;
                        });
                      }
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
            {props.mode === "create" ? (
              <UserTabAccessGrid
                idPrefix="create-tabs"
                selected={createTabs}
                disabled={pending}
                onChange={setCreateTabs}
              />
            ) : null}
            {selectedTenants.map(function (t) {
              return (
                <div key={t.id} className="mt-4 border border-m-border rounded-md p-3">
                  <p className="text-sm text-white mb-2">{tenantUiLabel(t)}</p>
                  <label className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
                    User type
                  </label>
                  <select
                    value={userTypeFor(t.id)}
                    onChange={function (e) {
                      const value = e.target.value as TenantUserType;
                      setUserTypesByTenant(function (prev) {
                        const next = Object.assign({}, prev);
                        next[t.id] = value;
                        return next;
                      });
                      setRolesByTenant(function (prev) {
                        const next = Object.assign({}, prev);
                        next[t.id] = membershipRoleForUserType(value, roleFor(t.id)) as MembershipRole;
                        return next;
                      });
                    }}
                    className="w-full max-w-sm bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent mb-3"
                  >
                    {TENANT_USER_TYPES.map(function (r) {
                      return (
                        <option key={r} value={r}>
                          {TENANT_USER_TYPE_LABELS[r]}
                        </option>
                      );
                    })}
                  </select>
                  {userTypeFor(t.id) === "salesman" ? (
                    <div className="flex flex-wrap gap-2 mb-3">
                      {availableCodesFor(t.id).map(function (opt) {
                        const on = hasCode(slsmanFor(t.id), opt.slsman);
                        return (
                          <button
                            type="button"
                            key={opt.slsman}
                            onClick={function () {
                              setSlsmanByTenant(function (prev) {
                                const next = Object.assign({}, prev);
                                next[t.id] = toggleCode(prev[t.id] || [], opt.slsman);
                                return next;
                              });
                            }}
                            className={`px-2 py-1 rounded text-xs border ${
                              on ? "border-m-accent bg-m-dark text-white" : "border-m-border text-m-text-muted"
                            }`}
                          >
                            {opt.slsman}
                            {opt.name ? " · " + opt.name : ""}
                          </button>
                        );
                      })}
                      {availableCodesFor(t.id).length === 0 ? (
                        <span className="text-xs text-m-text-muted">No Inform salesman codes on nte_invoice_h / nte_so_h for this tenant.</span>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-xs text-m-text-muted mb-3">Tenant Admin sees every salesman. Page grants below are unchanged.</p>
                  )}
                  {props.mode === "edit" ? (
                    <UserTabAccessGrid
                      idPrefix={"tabs-" + t.id}
                      selected={tabsFor(t.id)}
                      disabled={pending}
                      onChange={function (next) {
                        setTabsByTenant(function (prev) {
                          const copy = Object.assign({}, prev);
                          copy[t.id] = next;
                          return copy;
                        });
                      }}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        {props.mode === "edit" && user ? (
          <section className="card-shell">
            <div className="p-4 sm:p-5">
              <p className="card-shell-kicker">Ask Mike CRM</p>
              <div className="card-shell-title">Book role</div>
              <p className="mt-2 text-xs text-m-text-muted mb-3">
                Reuses public.crm_user_salesman — salesperson / manager / master plus Inform codes.
                Same store as CRM salesman admin. Codes come from nte_so_h / nte_invoice_h (read-only).
              </p>
              {props.crmSetupError ? (
                <p className="mb-3 text-sm text-amber-200">{props.crmSetupError}</p>
              ) : null}
              {(props.crmBooks || []).length === 0 ? (
                <p className="text-sm text-m-text-muted">Attach a tenant to assign a CRM book role.</p>
              ) : null}
              {(props.crmBooks || []).map(function (book) {
                const role = crmRoleByTenant[book.tenantId] || "salesperson";
                const codes = crmCodesByTenant[book.tenantId] || [];
                return (
                  <div key={book.tenantId} className="mb-4 border border-m-border rounded-md p-3">
                    <p className="text-sm text-white">{tenantUiLabel(book)}</p>
                    <p className="text-xs text-m-text-muted mb-2">{book.book}</p>
                    <label className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
                      CRM role
                    </label>
                    <select
                      value={role}
                      onChange={function (e) {
                        const value = e.target.value as CrmUserRole;
                        setCrmRoleByTenant(function (prev) {
                          const next = Object.assign({}, prev);
                          next[book.tenantId] = value;
                          return next;
                        });
                      }}
                      className="w-full max-w-sm bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent mb-3"
                    >
                      {CRM_USER_ROLES.map(function (r) {
                        const label = r === "master" ? "Master" : r === "manager" ? "Manager" : "Salesperson";
                        return (
                          <option key={r} value={r}>
                            {label}
                          </option>
                        );
                      })}
                    </select>
                    {role !== "master" ? (
                      <div className="flex flex-wrap gap-2 mb-3">
                        {book.availableSlsman.map(function (opt) {
                          const on = hasCode(codes, opt.slsman);
                          return (
                            <button
                              type="button"
                              key={opt.slsman}
                              onClick={function () {
                                setCrmCodesByTenant(function (prev) {
                                  const next = Object.assign({}, prev);
                                  next[book.tenantId] = toggleCode(prev[book.tenantId] || [], opt.slsman);
                                  return next;
                                });
                              }}
                              className={`px-2 py-1 rounded text-xs border ${
                                on ? "border-m-accent bg-m-dark text-white" : "border-m-border text-m-text-muted"
                              }`}
                            >
                              {opt.slsman}
                              {opt.name ? " · " + opt.name : ""}
                            </button>
                          );
                        })}
                        {book.availableSlsman.length === 0 ? (
                          <span className="text-xs text-m-text-muted">No Inform codes on this tenant book.</span>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-xs text-m-text-muted mb-3">Master stores slsman=* (existing convention).</p>
                    )}
                    <button
                      type="button"
                      disabled={pending}
                      onClick={function () {
                        saveCrm(book.tenantId);
                      }}
                      className="px-3 py-1.5 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
                    >
                      Save CRM role
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={pending}
            className="px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            {props.mode === "create" ? "Create user" : "Save user"}
          </button>
          {props.mode === "edit" && user && !seeded ? (
            <button
              type="button"
              disabled={pending}
              onClick={toggleActive}
              className="px-3 py-2 rounded border border-m-border text-sm text-white hover:border-m-accent disabled:opacity-50"
            >
              {active ? "Deactivate" : "Reactivate"}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
