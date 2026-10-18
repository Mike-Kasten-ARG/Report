"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { AuthScreen, authButtonClass } from "../../components/AuthScreen";
import {
  TENANT_FILTER_LIST_PATH,
  parseAuthTenantsPayload,
  tenantsFromSession,
  type FilterTenant,
} from "../../lib/auth/tenantFilter";
import { SELECT_TENANT_API_PATH } from "../../lib/auth/tenantSelection";
import { HOME_SCREEN_API_PATH, OVERVIEW_HREF, landingHrefFromHomeScreenPayload } from "../../lib/homeDashboard/landing";

type TenantOpt = FilterTenant;

export default function SelectTenantPage() {
  const router = useRouter();
  const { data, status, update } = useSession();
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
      return;
    }
    // Masters may switch tenant mid-session here; onContinue lands on that tenant's home screen.
    // Skip the bounce while Continue is in flight so update({tenantId}) cannot race to `/`.
    if (
      status === "authenticated" &&
      data &&
      data.user &&
      (data.user.tenantId || data.user.tenantSelection === "all") &&
      !pending &&
      !data.user.isMaster
    ) {
      router.replace("/");
    }
  }, [status, data, router, pending]);

  useEffect(() => {
    const fromSession = tenantsFromSession(data && data.user);
    if (fromSession.length) {
      setTenants(function (prev) {
        return prev.length ? prev : fromSession;
      });
      if (fromSession.length === 1) setSelected(fromSession[0].id);
    }
    if (status !== "authenticated") return;
    let cancelled = false;
    fetch(TENANT_FILTER_LIST_PATH)
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        if (cancelled) return;
        if (d && d.error) {
          setError(String(d.error));
          setLoading(false);
          return;
        }
        const list = parseAuthTenantsPayload(d);
        setTenants(list);
        if (list.length === 1) setSelected(list[0].id);
        setLoading(false);
      })
      .catch(function () {
        if (!cancelled) {
          setError("Could not load tenants.");
          setLoading(false);
        }
      });
    return function () {
      cancelled = true;
    };
  }, [status, data]);

  async function onContinue() {
    setError("");
    if (!selected) {
      setError("Pick one tenant to continue.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch(SELECT_TENANT_API_PATH, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantSelection: selected }),
      });
      const payload = await res.json().catch(function () {
        return {};
      });
      if (!res.ok) {
        setError(String((payload && payload.error) || "Forbidden tenant"));
        setPending(false);
        return;
      }
      await update({
        tenantId: payload.tenantId || selected,
        tenantSelection: payload.tenantSelection || selected,
      });
      let href = OVERVIEW_HREF;
      try {
        const res = await fetch(HOME_SCREEN_API_PATH);
        const data = await res.json().catch(function () {
          return {};
        });
        if (res.ok) href = landingHrefFromHomeScreenPayload(data);
      } catch {
        href = OVERVIEW_HREF;
      }
      router.replace(href);
      router.refresh();
    } catch {
      setError("Could not activate that tenant.");
      setPending(false);
    }
  }

  const isMaster = !!(data && data.user && data.user.isMaster);

  return (
    <AuthScreen
      title="Select tenant"
      subtitle={
        isMaster
          ? "Master accounts must pick one active tenant before entering the app."
          : "You have access to more than one tenant. Pick the one to use this session."
      }
      footer={
        isMaster ? (
          <p className="text-xs text-m-text-muted">
            <Link href="/master-settings/tenants" className="text-m-accent hover:underline">
              Add a tenant
            </Link>
            {" · "}
            <Link href="/admin/users" className="text-m-accent hover:underline">
              Open User Master without selecting a tenant
            </Link>
          </p>
        ) : null
      }
    >
      {loading ? <p className="mb-4 text-sm text-m-text-muted">Loading tenants…</p> : null}
      {error ? (
        <p id="tenant-error" className="mb-4 text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      <fieldset className="mb-6 max-h-80 w-full min-w-0 space-y-2 overflow-y-auto border-0 p-0">
        <legend className="sr-only">Available tenants</legend>
        {tenants.map(function (t) {
          const inputId = "tenant-" + t.id;
          return (
            <label
              key={t.id}
              htmlFor={inputId}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 ${
                selected === t.id ? "border-m-accent bg-m-dark" : "border-m-border hover:border-m-accent/60"
              }`}
            >
              <input
                id={inputId}
                type="radio"
                name="tenant"
                value={t.id}
                checked={selected === t.id}
                onChange={function () {
                  setSelected(t.id);
                }}
              />
              <span className="text-sm text-white">{t.displayLabel}</span>
            </label>
          );
        })}
        {!loading && tenants.length === 0 ? (
          <p className="text-sm text-m-text-muted">No tenants available.</p>
        ) : null}
      </fieldset>
      <button
        type="button"
        onClick={onContinue}
        disabled={pending || !selected}
        className={authButtonClass}
      >
        {pending ? "Continuing…" : "Continue"}
      </button>
    </AuthScreen>
  );
}
