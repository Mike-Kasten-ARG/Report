import { WhatIfBanner } from "../../components/WhatIfBanner";

export default function WhatIfOperationsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <WhatIfBanner prompt />
      {children}
    </>
  );
}
