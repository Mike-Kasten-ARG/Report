import type { Metadata } from "next";
import { SERVICE_PRODUCT_NAME } from "../../../lib/brand";
import JobDetailClient from "../../../components/service/jobs/JobDetailClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Job · " + SERVICE_PRODUCT_NAME,
};

export default function ServiceJobDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { tab?: string; created?: string };
}) {
  return <JobDetailClient jobId={params.id} tab={searchParams.tab} created={searchParams.created} />;
}
