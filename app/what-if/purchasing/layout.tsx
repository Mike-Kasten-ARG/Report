import { WhatIfBanner } from "../../components/WhatIfBanner";

export default function WhatIfPurchasingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <WhatIfBanner prompt />
      {children}
    </>
  );
}
