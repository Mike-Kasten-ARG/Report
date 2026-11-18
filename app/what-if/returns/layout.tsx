import { WhatIfBanner } from "../../components/WhatIfBanner";

export default function WhatIfReturnsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <WhatIfBanner prompt />
      {children}
    </>
  );
}
