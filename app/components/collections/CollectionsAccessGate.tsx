import type { ReactNode } from "react";
import { collectionsPageSelectTenantDenied } from "../../lib/collections/pageAuth";
import CrmSelectTenant from "../crm/CrmSelectTenant";

/** Same Select a tenant notice as CRM. Skips children so Collections does not fetch. */
export default async function CollectionsAccessGate({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  if (await collectionsPageSelectTenantDenied()) {
    return <CrmSelectTenant title={title} />;
  }
  return <>{children}</>;
}
