import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SERVICE_PRODUCT_NAME } from "../lib/brand";
import { SERVICE_DASHBOARD_HREF } from "../lib/service/routes";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dashboard · " + SERVICE_PRODUCT_NAME,
  description: "Today's jobs, sold estimates, open estimates, unpaid invoices, and revenue MTD.",
};

/** `/service` lands on the dashboard page. */
export default function ServiceHomePage() {
  redirect(SERVICE_DASHBOARD_HREF);
}
