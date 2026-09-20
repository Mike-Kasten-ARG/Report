"use client";

import { useEffect, useState } from "react";
import UserMasterEditor from "../../../components/admin/UserMasterEditor";
import { ADMIN_API_USERS } from "../../../lib/admin/routes";

type TenantOpt = { id: string; name: string; companyTag: string };

export default function AdminUserCreatePage() {
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(function () {
    fetch(ADMIN_API_USERS)
      .then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) throw new Error(data.error || "Failed to load tenants");
          return data;
        });
      })
      .then(function (data) {
        setTenants(Array.isArray(data.tenants) ? data.tenants : []);
      })
      .catch(function (e) {
        setError(e && e.message ? String(e.message) : "Failed to load tenants");
      })
      .finally(function () {
        setLoading(false);
      });
  }, []);

  if (loading) return <p className="text-sm text-m-text-muted">Loading…</p>;
  if (error) {
    return (
      <p className="text-sm text-red-300" role="alert">
        {error}
      </p>
    );
  }
  return <UserMasterEditor mode="create" tenants={tenants} />;
}
