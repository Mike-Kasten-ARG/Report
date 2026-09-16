import type { Metadata } from "next";
import CollectionsAgingCards from "../../components/CollectionsAgingCards";
import CollectionsAgingDrill from "../../components/CollectionsAgingDrill";

export const metadata: Metadata = {
  title: "Aging · MCubed Collections",
  description: "Open AR aging by days past due for Collections.",
};

export const dynamic = "force-dynamic";

export default function CollectionsAgingPage() {
  return (
    <div>
      <CollectionsAgingCards />
      <CollectionsAgingDrill />
    </div>
  );
}
