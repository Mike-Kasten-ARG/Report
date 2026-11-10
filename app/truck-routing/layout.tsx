import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireMasterPage } from "../lib/auth/requireMasterPage";
import { TRUCK_ROUTING_PRODUCT_NAME } from "../lib/comingSoon";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Coming soon · " + TRUCK_ROUTING_PRODUCT_NAME,
  description: TRUCK_ROUTING_PRODUCT_NAME + " is coming soon.",
};

export default async function TruckRoutingLayout({ children }: { children: ReactNode }) {
  await requireMasterPage();
  return children;
}
