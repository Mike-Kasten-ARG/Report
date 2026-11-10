import type { Metadata } from "next";
import CollectorsDesk from "../../components/collections/CollectorsDesk";
import CollectionsPageFrame from "../../components/CollectionsPageFrame";

export const metadata: Metadata = {
  title: "Collectors · Ask Mike Collections",
  description: "Assign customers to collectors and review queues, balance, overdue follow-ups, broken promises, activity, and recovery.",
};

export const dynamic = "force-dynamic";

export default function CollectionsCollectorsPage() {
  return (
    <CollectionsPageFrame title="Collectors">
      <CollectorsDesk />
    </CollectionsPageFrame>
  );
}
