"use client";

import { useEffect, useState } from "react";
import AskMikeAdminErrorState from "../../../components/admin/AskMikeAdminErrorState";
import AskMikeAdminLoading from "../../../components/admin/AskMikeAdminLoading";
import UserMasterEditor from "../../../components/admin/UserMasterEditor";
import { ADMIN_API_USERS } from "../../../lib/admin/routes";

type TenantOpt = { id: string; name: string; companyTag: string };

export default function AdminUserCreatePage() {
  const [tenants, setTenants] = useState<TenantOpt[]>([]);
  const [availableSlsmanByTenant, setAvailableSlsmanByTenant] = useState<
    Record<string, { slsman: string; name: string }[]>
  >({});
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
        setAvailableSlsmanByTenant(data.availableSlsmanByTenant || {});
      })
      .catch(function (e) {
        setError(e && e.message ? String(e.message) : "Failed to load tenants");
      })
      .finally(function () {
        setLoading(false);
      });
  }, []);

  if (loading) return <AskMikeAdminLoading label="Loading user form" />;
  if (error) return <AskMikeAdminErrorState error={error} />;
  return <UserMasterEditor mode="create" tenants={tenants} availableSlsmanByTenant={availableSlsmanByTenant} />;
}
