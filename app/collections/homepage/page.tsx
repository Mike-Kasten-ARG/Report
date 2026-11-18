import type { Metadata } from "next";
import CollectionsAgingCards from "../../components/CollectionsAgingCards";
import CollectionsPageFrame from "../../components/CollectionsPageFrame";

export const metadata: Metadata = {
  title: "Aging Dashboard · Ask Mike Collections",
  description: "Open AR aging by days past due. Drill a bucket into Letters.",
};

export const dynamic = "force-dynamic";

/** Slim manager strip above Coder 1 Aging cards. Do not fold the strip into those cards. */
export default function CollectionsHomepage() {
  return (
    <CollectionsPageFrame title="Aging Dashboard">
      <CollectionsAgingCards asPage />
    </CollectionsPageFrame>
  );
}
