import type { Metadata } from "next";
import CollectionsTaskList from "../../components/CollectionsTaskList";

export const metadata: Metadata = {
  title: "Task List · MCubed Collections",
  description: "Collections follow-up queue derived from open AR aging.",
};

export const dynamic = "force-dynamic";

export default function CollectionsTaskListPage() {
  return <CollectionsTaskList />;
}
