import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireMasterPage } from "../lib/auth/requireMasterPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Coming soon · MCubed CRM",
  description: "MCubed CRM is coming soon.",
};

export default async function CrmLayout({ children }: { children: ReactNode }) {
  await requireMasterPage();
  return <>{children}</>;
}
