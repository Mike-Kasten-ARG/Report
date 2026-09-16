import type { ReactNode } from "react";

/** Content slot only. Shared /crm chrome owns Accounts | Contacts | Activity nav. */
export default function CrmAccountsFrame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">{children}</div>;
}
