import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireMasterPage } from "../lib/auth/requireMasterPage";
import { CYCLE_COUNT_BODY, CYCLE_COUNT_HEADING, CYCLE_COUNT_PRODUCT_NAME } from "../lib/comingSoon";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: CYCLE_COUNT_HEADING + " · " + CYCLE_COUNT_PRODUCT_NAME,
  description: CYCLE_COUNT_BODY,
};

export default async function CycleCountLayout({ children }: { children: ReactNode }) {
  await requireMasterPage();
  return children;
}
