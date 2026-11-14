import { WhatIfBanner } from "../../components/WhatIfBanner";

export default function WhatIfOpenOrdersLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <WhatIfBanner prompt />
      {children}
    </>
  );
}
