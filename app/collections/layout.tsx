import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireMasterPage } from "../lib/auth/requireMasterPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MCubed Collections",
  description: "MCubed Collections",
};

export default async function CollectionsLayout({ children }: { children: ReactNode }) {
  await requireMasterPage();
  return <>{children}</>;
}
