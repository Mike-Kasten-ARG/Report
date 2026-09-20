"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import UserMasterEditor from "../../../components/admin/UserMasterEditor";
import { adminUserApiHref } from "../../../lib/admin/routes";

export default function AdminUserDetailPage() {
  const params = useParams();
  const id = String((params && (params.id as string)) || "").trim();
  const [payload, setPayload] = useState<any>(null);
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

  if (loading) return <p className="text-sm text-m-text-muted">Loading user…</p>;
  if (error) {
    return (
      <p className="text-sm text-red-300" role="alert">
        {error}
      </p>
    );
  }
  if (!payload || !payload.user) {
    return <p className="text-sm text-m-text-muted">User not found.</p>;
  }
  return (
    <UserMasterEditor
      mode="edit"
      user={payload.user}
      tenants={Array.isArray(payload.tenants) ? payload.tenants : []}
      crmBooks={Array.isArray(payload.crmBooks) ? payload.crmBooks : []}
      crmSetupError={payload.crmSetupError || null}
    />
  );
}
