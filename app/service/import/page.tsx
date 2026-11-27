import type { Metadata } from "next";
import ImportWizard from "../../components/service/import/ImportWizard";
import { requireLiveSessionOrRedirect } from "../../lib/auth/requireProductPage";

export const metadata: Metadata = {
  title: "Import · AskMike Service",
  description: "Import customers, locations, equipment, and pricebook from ServiceTitan CSV.",
};

export const dynamic = "force-dynamic";

export default async function ServiceImportPage() {
  await requireLiveSessionOrRedirect();
  return (
    <div className="p-6">
      <ImportWizard />
    </div>
  );
}
