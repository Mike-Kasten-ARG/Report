import { WhatIfBanner } from "../../components/WhatIfBanner";

export default function WhatIfGlLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <WhatIfBanner prompt />
      {children}
    </>
  );
}
