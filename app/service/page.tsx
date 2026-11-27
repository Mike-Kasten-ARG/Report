import type { Metadata } from "next";
import DashboardView from "../components/service/dashboard/DashboardView";
import { SERVICE_PRODUCT_NAME } from "../lib/brand";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dashboard · " + SERVICE_PRODUCT_NAME,
  description: "Today's jobs, sold estimates, open estimates, unpaid invoices, and revenue MTD.",
};

/** `/service` is the dashboard; `/service/dashboard` is the same view. */
export default function ServiceHomePage() {
  return <DashboardView />;
}
