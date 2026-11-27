import type { Metadata } from "next";
import PricebookScreen from "../../components/service/pricebook/PricebookScreen";
import { requireLiveSessionOrRedirect } from "../../lib/auth/requireProductPage";

export const metadata: Metadata = {
  title: "Pricebook · AskMike Service",
  description: "Parts, services, and equipment models.",
};

export const dynamic = "force-dynamic";

export default async function ServicePricebookPage() {
  await requireLiveSessionOrRedirect();
  return (
    <div className="p-6">
      <PricebookScreen />
    </div>
  );
}
