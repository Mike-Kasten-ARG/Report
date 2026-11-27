import type { Metadata } from "next";
import ImportWizard from "../../components/service/import/ImportWizard";

export const metadata: Metadata = {
  title: "Import · AskMike Service",
  description: "Import customers, locations, equipment, and pricebook from ServiceTitan CSV.",
};

export const dynamic = "force-dynamic";

export default function ServiceImportPage() {
  return (
    <div className="p-6">
      <ImportWizard />
    </div>
  );
}
