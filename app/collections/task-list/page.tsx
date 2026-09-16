import type { Metadata } from "next";
import CollectionsTaskList from "../../components/CollectionsTaskList";

export const metadata: Metadata = {
  title: "Task List · MCubed Collections",
  description: "Collections follow-up queue and calendar for aged open invoices.",
};

export const dynamic = "force-dynamic";

export default function CollectionsTaskListPage() {
  return <CollectionsTaskList />;
}
