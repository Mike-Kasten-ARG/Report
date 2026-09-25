"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ADMIN_CRM_USERS_HREF,
  ADMIN_CRM_USER_MASTER_TITLE,
  adminCrmUserApiHref,
  adminUserHref,
} from "../../lib/admin/routes";
import { CRM_USER_ROLES, type CrmUserRole } from "../../lib/auth/crmRoles";
import { tenantUiLabel } from "../../lib/auth/tenantFilter";
import AskMikeAdminErrorState from "./AskMikeAdminErrorState";
import AskMikeAdminLoading from "./AskMikeAdminLoading";
import AskMikeAdminPageHeader from "./AskMikeAdminPageHeader";

type SlsmanOpt = { slsman: string; name: string };
type UserDetail = {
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

export default function CrmUserMasterEditor() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const userId = String((params && (params.id as string)) || "").trim();
  const tenantId = String(searchParams.get("tenantId") || "").trim();
  const [user, setUser] = useState<UserDetail | null>(null);
  const [tenant, setTenant] = useState<{ id: string; name: string; companyTag: string } | null>(null);
  const [available, setAvailable] = useState<SlsmanOpt[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [role, setRole] = useState<CrmUserRole>("salesperson");
  const [codes, setCodes] = useState<string[]>([]);

  useEffect(
    function () {
      if (!userId) {
        setError("User id is required");
        setLoading(false);
        return;
      }
      if (!tenantId) {
        setError("tenantId is required");
        setLoading(false);
        return;
      }
      setLoading(true);
      fetch(adminCrmUserApiHref(userId) + "?tenantId=" + encodeURIComponent(tenantId))
        .then(function (res) {
          return res.json().then(function (data) {
            if (!res.ok) throw new Error(data.error || "Failed to load CRM user");
            return data;
          });
        })
        .then(function (data) {
          setUser(data.user || null);
          setTenant(data.tenant || null);
          setAvailable(Array.isArray(data.availableSlsman) ? data.availableSlsman : []);
          setEnabled(!!(data.user && data.user.enabled));
          const nextRole = data.user && data.user.role;
          setRole(
            nextRole === "master" || nextRole === "manager" || nextRole === "salesperson"
              ? nextRole
              : "salesperson"
          );
          setCodes(data.user && Array.isArray(data.user.slsmanCodes) ? data.user.slsmanCodes.slice() : []);
          setError("");
        })
        .catch(function (e) {
          setError(e && e.message ? String(e.message) : "Failed to load CRM user");
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [tenantId, userId]
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError("");
    setNotice("");
    setPending(true);
    try {
      const res = await fetch(adminCrmUserApiHref(user.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: tenantId,
          enabled: enabled,
          role: role,
          slsmanCodes: codes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "CRM save failed");
      setNotice("CRM access saved.");
      if (data.user) {
        setUser(data.user);
        setEnabled(!!data.user.enabled);
        setCodes(Array.isArray(data.user.slsmanCodes) ? data.user.slsmanCodes.slice() : []);
      }
      router.refresh();
    } catch (err: any) {
      setError(err && err.message ? String(err.message) : "CRM save failed");
    }
    setPending(false);
  }

  if (loading) return <AskMikeAdminLoading label="Loading CRM user" />;
  if (error && !user) return <AskMikeAdminErrorState error={error} />;
  if (!user) return <AskMikeAdminErrorState title="User not found" error="That login is not on this tenant." />;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <AskMikeAdminPageHeader title={user.username}>
            {ADMIN_CRM_USER_MASTER_TITLE}
            {tenant ? " · " + tenantUiLabel(tenant) : ""}. Access is stored on this tenant only.
          </AskMikeAdminPageHeader>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={ADMIN_CRM_USERS_HREF + (tenantId ? "?tenantId=" + encodeURIComponent(tenantId) : "")}
            className="px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent"
          >
            Back to CRM users
          </Link>
          <Link
            href={adminUserHref(user.id)}
            className="px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent"
          >
            BI User Master
          </Link>
        </div>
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
            <p className="card-shell-kicker">Ask Mike CRM</p>
            <div className="card-shell-title">Access</div>
            <p className="mt-2 text-xs text-m-text-muted mb-3">
              public.crm_user_access for this tenant. Master and the locked Demo login keep CRM
              even if this box is off.
            </p>
            <label className="flex items-center gap-2 text-sm text-white">
              <input
                type="checkbox"
                checked={enabled}
                disabled={pending}
                onChange={function (e) {
                  setEnabled(e.target.checked);
                }}
              />
              Grant CRM access on {tenant ? tenantUiLabel(tenant) : "this tenant"}
            </label>
            {user.forceDemo ? (
              <p className="mt-2 text-xs text-m-text-muted">
                Locked Demo user — Demo Mode / Mike&apos;s Supply House still receives CRM.
              </p>
            ) : null}
          </div>
        </section>

        <section className="card-shell">
          <div className="p-4 sm:p-5">
            <p className="card-shell-kicker">Ask Mike CRM</p>
            <div className="card-shell-title">Book role</div>
            <p className="mt-2 text-xs text-m-text-muted mb-3">
              Reuses public.crm_user_salesman — salesperson / manager / master plus Inform codes.
              Codes come from nte_so_h / nte_invoice_h (read-only).
            </p>
            <p className="text-xs text-m-text-muted mb-2">{user.book}</p>
            <label className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">CRM role</label>
            <select
              value={role}
              onChange={function (e) {
                setRole(e.target.value as CrmUserRole);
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
                {available.map(function (opt) {
                  const on = hasCode(codes, opt.slsman);
                  return (
                    <button
                      type="button"
                      key={opt.slsman}
                      onClick={function () {
                        setCodes(toggleCode(codes, opt.slsman));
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
                {available.length === 0 ? (
                  <span className="text-xs text-m-text-muted">No Inform codes on this tenant book.</span>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-m-text-muted mb-3">Master stores slsman=* (existing convention).</p>
            )}
          </div>
        </section>

        <button
          type="submit"
          disabled={pending}
          className="px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          Save CRM user
        </button>
      </form>
    </div>
  );
}
