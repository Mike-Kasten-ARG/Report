"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";

type TenantOpt = { id: string; name: string; companyTag: string };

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
    if (status === "authenticated" && data && data.user && data.user.tenantId) {
      router.replace("/");
    }
  }, [status, data, router]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/tenants")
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
        const list = Array.isArray(d.tenants) ? d.tenants : [];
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
  }, []);

  async function onContinue() {
    setError("");
    if (!selected) {
      setError("Pick one tenant to continue.");
      return;
    }
    setPending(true);
    try {
      await update({ tenantId: selected });
      router.replace("/");
      router.refresh();
    } catch {
      setError("Could not activate that tenant.");
      setPending(false);
    }
  }

  const isMaster = !!(data && data.user && data.user.isMaster);

  return (
    <div
      className="min-h-dvh flex items-center justify-center bg-m-dark px-4 py-8"
      style={{
        paddingTop: "max(2rem, env(safe-area-inset-top, 0px))",
        paddingBottom: "max(2rem, env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div className="w-full max-w-md bg-m-card border border-m-border rounded-lg p-6 shadow-lg">
        <h1 className="text-xl font-bold text-white mb-1">Select tenant</h1>
        <p className="text-sm text-m-text-muted mb-5">
          {isMaster
            ? "Master accounts must pick one active tenant before entering the app."
            : "You have access to more than one tenant. Pick the one to use this session."}
        </p>
        {loading ? <p className="text-sm text-m-text-muted">Loading tenants…</p> : null}
        {error ? (
          <p className="mb-4 text-sm text-red-300" role="alert">
            {error}
          </p>
        ) : null}
        <div className="space-y-2 mb-6 max-h-80 overflow-y-auto">
          {tenants.map(function (t) {
            return (
              <label
                key={t.id}
                className={`flex items-center gap-3 px-3 py-3 min-h-11 rounded border cursor-pointer ${
                  selected === t.id ? "border-m-accent bg-m-dark" : "border-m-border hover:border-m-accent/60"
                }`}
              >
                <input
                  type="radio"
                  name="tenant"
                  value={t.id}
                  checked={selected === t.id}
                  onChange={function () {
                    setSelected(t.id);
                  }}
                />
                <span className="text-sm text-white">
                  {t.name}
                  <span className="text-m-text-muted"> · {t.companyTag}</span>
                </span>
              </label>
            );
          })}
          {!loading && tenants.length === 0 ? (
            <p className="text-sm text-m-text-muted">No tenants available.</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onContinue}
          disabled={pending || !selected}
          className="w-full min-h-11 px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Continuing…" : "Continue"}
        </button>
        {isMaster ? (
          <p className="mt-4 text-center text-xs text-m-text-muted">
            <Link href="/master-settings/users" className="text-m-accent hover:underline">
              Open User Master without selecting a tenant
            </Link>
          </p>
        ) : null}
      </div>
    </div>
  );
}
