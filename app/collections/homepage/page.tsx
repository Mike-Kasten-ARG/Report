import type { Metadata } from "next";
import CollectionsAgingCards from "../../components/CollectionsAgingCards";
import CollectionsTaskList from "../../components/CollectionsTaskList";

export const metadata: Metadata = {
  title: "Task List · MCubed Collections",
  description: "Collections follow-up queue derived from open AR aging.",
};

export const dynamic = "force-dynamic";

export default function CollectionsHomepage() {
  return (
    <div>
      <CollectionsAgingCards />
      <div className="mt-10">
        <CollectionsTaskList />
      </div>
    </div>
  );
}
