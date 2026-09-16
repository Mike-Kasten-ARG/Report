import ReportStudio from "../../components/reports/ReportStudio";

export default function ReportEditorPage({ params }: { params: { id: string } }) {
  return <ReportStudio id={params.id} mode="edit" />;
}
