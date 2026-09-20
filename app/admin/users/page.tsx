"use client";

import { Suspense } from "react";
import AskMikeAdminLoading from "../../components/admin/AskMikeAdminLoading";
import UserMasterList from "../../components/admin/UserMasterList";

export default function AdminUsersPage() {
  return (
    <Suspense fallback={<AskMikeAdminLoading label="Loading users" />}>
      <UserMasterList />
    </Suspense>
  );
}
