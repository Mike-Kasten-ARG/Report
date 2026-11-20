import { Suspense } from "react";
import GlAlignBanner from "../components/GlAlignBanner";
import { requireProductPage } from "../lib/auth/requireProductPage";

export const dynamic = "force-dynamic";

export default async function GlDashLayout({ children }: { children: React.ReactNode }) {
  await requireProductPage("bi");
  return (
    <>
      <Suspense fallback={null}>
        <GlAlignBanner />
      </Suspense>
      {children}
    </>
  );
}
