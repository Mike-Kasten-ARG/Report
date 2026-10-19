import { Suspense } from "react";
import GlAlignBanner from "../components/GlAlignBanner";

export default function GlDashLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <GlAlignBanner />
      </Suspense>
      {children}
    </>
  );
}
