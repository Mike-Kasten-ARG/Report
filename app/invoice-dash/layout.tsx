import { WhatIfBanner } from "../components/WhatIfBanner";

export default function InvoiceDashLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <WhatIfBanner />
      {children}
    </>
  );
}
