import type { ReactNode } from "react";
import { requireLiveSessionOrRedirect } from "../lib/auth/requireProductPage";

export const dynamic = "force-dynamic";

export default async function NoAccessLayout({ children }: { children: ReactNode }) {
  await requireLiveSessionOrRedirect();
  return children;
}
