import type { Metadata } from "next";
import CollectionsPageFrame from "../../components/CollectionsPageFrame";
import CollectionsTaskList from "../../components/CollectionsTaskList";

export const metadata: Metadata = {
  title: "Task List · MCubed Collections",
  description: "Collections follow-up queue derived from open AR aging.",
};

export const dynamic = "force-dynamic";

/** Slim manager strip above homepage content. Coder 1 Aging cards stay below this frame. */
export default function CollectionsHomepage() {
  return (
    <CollectionsPageFrame>
      <CollectionsTaskList />
    </CollectionsPageFrame>
  );
}
