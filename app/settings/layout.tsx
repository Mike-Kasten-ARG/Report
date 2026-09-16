import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Workspace · MCubed BI",
};

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
