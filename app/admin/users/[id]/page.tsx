"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import AskMikeAdminErrorState from "../../../components/admin/AskMikeAdminErrorState";
import AskMikeAdminLoading from "../../../components/admin/AskMikeAdminLoading";
import UserMasterEditor from "../../../components/admin/UserMasterEditor";
import { adminUserApiHref } from "../../../lib/admin/routes";

type DetailPayload = {
  user: {
    id: string;
    username: string;
    active: boolean;
    isMaster: boolean;
    email?: string | null;
    seededMaster?: boolean;
    memberships: {
      tenantId: string;
      tenantName: string;
      tenantCompanyTag: string;
      role: string;
      allowedTabs: string[];
      userType?: string;
      slsmanCodes?: string[];
    }[];
  };
  tenants: { id: string; name: string; companyTag: string }[];
  availableSlsmanByTenant?: Record<string, { slsman: string; name: string }[]>;
};

export default function AdminUserDetailPage() {
  const params = useParams();
  const id = String((params && (params.id as string)) || "").trim();
  const [payload, setPayload] = useState<DetailPayload | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(
    function () {
      if (!id) {
        setError("User id is required");
        setLoading(false);
        return;
      }
      fetch(adminUserApiHref(id))
        .then(function (res) {
          return res.json().then(function (data) {
            if (!res.ok) throw new Error(data.error || "Failed to load user");
            return data;
          });
        })
        .then(function (data) {
          setPayload(data);
        })
        .catch(function (e) {
          setError(e && e.message ? String(e.message) : "Failed to load user");
        })
        .finally(function () {
          setLoading(false);
        });
    },
    [id]
  );

  if (loading) return <AskMikeAdminLoading label="Loading user" />;
  if (error) return <AskMikeAdminErrorState error={error} />;
  if (!payload || !payload.user) {
    return <AskMikeAdminErrorState title="User not found" error="That login is not in public.users." />;
  }
  return (
    <UserMasterEditor
      mode="edit"
      user={payload.user}
      tenants={Array.isArray(payload.tenants) ? payload.tenants : []}
      availableSlsmanByTenant={payload.availableSlsmanByTenant || {}}
    />
  );
}
