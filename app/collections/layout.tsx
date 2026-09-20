import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireProductPage } from "../lib/auth/requireProductPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ask Mike Collections",
  description: "Collections home, aging, task list, collectors, invoices exceeding promise, and letters.",
};

export default async function CollectionsLayout({ children }: { children: ReactNode }) {
  await requireProductPage("collections");
  return <>{children}</>;
}
