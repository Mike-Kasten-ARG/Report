import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireMasterPage } from "../lib/auth/requireMasterPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MCubed Collections",
  description: "Collections follow-up, letters, and aged open AR.",
};

export default async function CollectionsLayout({ children }: { children: ReactNode }) {
  await requireMasterPage();
  return <>{children}</>;
}
