import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "MCubed Collections",
  description: "AR collections task list for aged open invoices.",
};

export default function CollectionsLayout({ children }: { children: ReactNode }) {
  return children;
}
