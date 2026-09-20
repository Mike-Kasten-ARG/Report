import type { ReactNode } from "react";

/** Content slot only. Shared /crm chrome owns Accounts | Contacts | Activity nav. */
export default function CrmAccountsFrame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full min-w-0 max-w-6xl overflow-x-hidden px-4 py-6 sm:px-6">{children}</div>;
}
