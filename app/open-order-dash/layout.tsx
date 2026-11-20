import { WhatIfBanner } from "../components/WhatIfBanner";
import { requireProductPage } from "../lib/auth/requireProductPage";

export const dynamic = "force-dynamic";

export default async function OpenOrderDashLayout({ children }: { children: React.ReactNode }) {
  await requireProductPage("bi");
  return (
    <>
      <WhatIfBanner />
      {children}
    </>
  );
}
