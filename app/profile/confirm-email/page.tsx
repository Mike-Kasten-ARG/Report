import type { Metadata } from "next";
import { Suspense } from "react";
import AskMikeAdminLoading from "../../components/admin/AskMikeAdminLoading";
import { requireLiveSessionOrRedirect } from "../../lib/auth/requireProductPage";
import ConfirmEmailClient from "./ConfirmEmailClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Confirm email · Ask Mike BI",
};

export default async function ConfirmProfileEmailPage() {
  await requireLiveSessionOrRedirect();
  return (
    <Suspense fallback={<AskMikeAdminLoading label="Confirming email" />}>
      <ConfirmEmailClient />
    </Suspense>
  );
}
