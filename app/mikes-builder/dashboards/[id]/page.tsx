import DashboardStudio from "../../../components/dashboards/DashboardStudio";

export default function DashboardEditorPage({ params }: { params: { id: string } }) {
  return <DashboardStudio id={params.id} />;
}
