import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Coming soon · MCubed CRM",
  description: "MCubed CRM is coming soon.",
};

export default function CrmLayout({ children }: { children: ReactNode }) {
  return children;
}
