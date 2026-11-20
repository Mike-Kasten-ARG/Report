import type { Metadata } from "next";
import { requireLiveSessionOrRedirect } from "../lib/auth/requireProductPage";

export const metadata: Metadata = {
  title: "Workspace · Ask Mike BI",
};

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  await requireLiveSessionOrRedirect();
  return <>{children}</>;
}
