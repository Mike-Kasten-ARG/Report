import type { ReactNode } from "react";

/** Content slot only. Coder 5 owns /crm chrome; Pipeline + Manager Dashboard share the CRM_NAV hook. */
export default function CrmOpportunitiesFrame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full min-w-0 max-w-[90rem] overflow-x-hidden px-4 py-6 sm:px-6">{children}</div>;
}
