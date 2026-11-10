import { WhatIfBanner } from "../../components/WhatIfBanner";

export default function WhatIfInvoiceLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <WhatIfBanner prompt />
      {children}
    </>
  );
}
