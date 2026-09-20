"use client";

import { Suspense } from "react";
import UserMasterList from "../../components/admin/UserMasterList";

export default function AdminUsersPage() {
  return (
    <Suspense fallback={<p className="text-sm text-m-text-muted">Loading User Master…</p>}>
      <UserMasterList />
    </Suspense>
  );
}
