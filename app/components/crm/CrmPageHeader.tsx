import type { ReactNode } from "react";
import { CRM_PRODUCT_NAME } from "../../lib/brand";
import ChromeProductLabel from "../ChromeProductLabel";

export default function CrmPageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <ChromeProductLabel>{CRM_PRODUCT_NAME}</ChromeProductLabel>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">{title}</h1>
      {children ? <div className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">{children}</div> : null}
    </>
  );
}
