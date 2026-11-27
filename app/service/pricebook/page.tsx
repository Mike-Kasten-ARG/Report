import type { Metadata } from "next";
import PricebookScreen from "../../components/service/pricebook/PricebookScreen";

export const metadata: Metadata = {
  title: "Pricebook · AskMike Service",
  description: "Parts, services, and equipment models.",
};

export const dynamic = "force-dynamic";

export default function ServicePricebookPage() {
  return (
    <div className="p-6">
      <PricebookScreen />
    </div>
  );
}
