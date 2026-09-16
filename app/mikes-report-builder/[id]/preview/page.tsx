import ReportStudio from "../../../components/reports/ReportStudio";

export default function ReportPreviewPage({ params }: { params: { id: string } }) {
  return <ReportStudio id={params.id} mode="preview" />;
}
