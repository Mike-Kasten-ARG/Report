import type { ReactNode } from "react";

/** High-contrast product eyebrow for signed-in BI / CRM / Collections chrome. */
export default function ChromeProductLabel({
  children,
  id,
}: {
  children: ReactNode;
  id?: string;
}) {
  return (
    <p id={id} className="chrome-product-label">
      {children}
    </p>
  );
}
