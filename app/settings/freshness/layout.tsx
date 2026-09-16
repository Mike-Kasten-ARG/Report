import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Data freshness · Workspace · MCubed BI",
};

export default function DataFreshnessLayout({ children }: { children: React.ReactNode }) {
  return children;
}
