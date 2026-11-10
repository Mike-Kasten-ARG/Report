import type { Metadata } from "next";
import CollectionsPageFrame from "../../components/CollectionsPageFrame";
import CollectionsTaskList from "../../components/CollectionsTaskList";

export const metadata: Metadata = {
  title: "Task List · Ask Mike Collections",
  description: "Collections follow-up queue and calendar for aged open invoices.",
};

export const dynamic = "force-dynamic";

export default function CollectionsTaskListPage() {
  return (
    <CollectionsPageFrame title="Task List">
      <CollectionsTaskList />
    </CollectionsPageFrame>
  );
}
