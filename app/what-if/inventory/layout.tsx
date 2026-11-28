import { WhatIfBanner } from "../../components/WhatIfBanner";

export default function WhatIfInventoryLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <WhatIfBanner prompt />
      {children}
    </>
  );
}
