import type { Metadata } from "next";
import { SERVICE_PRODUCT_NAME } from "../../lib/brand";
import JobsListClient from "../../components/service/jobs/JobsListClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Jobs · " + SERVICE_PRODUCT_NAME,
};

export default function ServiceJobsPage({
  searchParams,
}: {
  searchParams: { status?: string; new?: string };
}) {
  return <JobsListClient status={searchParams.status} openNew={searchParams.new === "1"} />;
}
