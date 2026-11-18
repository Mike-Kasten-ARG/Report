import { WhatIfBanner } from "../components/WhatIfBanner";

export default function OpenOrderDashLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <WhatIfBanner />
      {children}
    </>
  );
}
