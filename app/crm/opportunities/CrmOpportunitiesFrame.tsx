import type { ReactNode } from "react";

/** Content slot only. Coder 5 owns /crm chrome; Opportunities is appended in CRM_NAV. */
export default function CrmOpportunitiesFrame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-6">{children}</div>;
}
