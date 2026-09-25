"use client";

import { Suspense } from "react";
import AskMikeAdminLoading from "../../components/admin/AskMikeAdminLoading";
import CrmUserMasterList from "../../components/admin/CrmUserMasterList";

export default function AdminCrmUsersPage() {
  return (
    <Suspense fallback={<AskMikeAdminLoading label="Loading CRM users" />}>
      <CrmUserMasterList />
    </Suspense>
  );
}
