import { WhatIfBanner } from "../../components/WhatIfBanner";

export default function WhatIfArLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <WhatIfBanner prompt />
      {children}
    </>
  );
}
