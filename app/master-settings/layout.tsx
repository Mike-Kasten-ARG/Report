import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireLiveSessionOrRedirect } from "../lib/auth/requireProductPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Master Settings · Ask Mike BI",
};

export default async function MasterSettingsLayout({ children }: { children: React.ReactNode }) {
  const session = await requireLiveSessionOrRedirect();
  const user = session && session.user;
  if (!user || !user.userId) {
    redirect("/login");
  }
  if (!user.isMaster) {
    redirect("/");
  }
  return <>{children}</>;
}
