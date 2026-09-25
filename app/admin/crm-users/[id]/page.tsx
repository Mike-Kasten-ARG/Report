"use client";

import { Suspense } from "react";
import AskMikeAdminLoading from "../../../components/admin/AskMikeAdminLoading";
import CrmUserMasterEditor from "../../../components/admin/CrmUserMasterEditor";

export default function AdminCrmUserDetailPage() {
  return (
    <Suspense fallback={<AskMikeAdminLoading label="Loading CRM user" />}>
      <CrmUserMasterEditor />
    </Suspense>
  );
}
