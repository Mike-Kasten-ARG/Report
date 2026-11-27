import type { Metadata } from "next";
import ReportsView from "../../components/service/reports/ReportsView";
import { SERVICE_PRODUCT_NAME } from "../../lib/brand";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reports · " + SERVICE_PRODUCT_NAME,
  description: "Repair vs replace, revenue, close rate, and revenue by technician.",
};

export default function ServiceReportsPage() {
  return <ReportsView />;
}
