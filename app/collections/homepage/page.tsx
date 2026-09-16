import type { Metadata } from "next";
import CollectionsAgingCards from "../../components/CollectionsAgingCards";

export const metadata: Metadata = {
  title: "Aging Dashboard · MCubed Collections",
  description: "Open AR aging by days past due. Drill a bucket into Letters.",
};

export const dynamic = "force-dynamic";

export default function CollectionsHomepage() {
  return <CollectionsAgingCards asPage />;
}
