import type { ReactNode } from "react";
import { requireProductPage } from "../lib/auth/requireProductPage";

export const dynamic = "force-dynamic";

export default async function ArApDashLayout({ children }: { children: ReactNode }) {
  await requireProductPage("bi");
  return children;
}
