import { crmPageSelectTenantDenied } from "../../lib/crm/accountsAuth";
import CrmPickOneCompany from "./CrmPickOneCompany";
import CrmSelectTenant from "./CrmSelectTenant";

export default async function CrmPageAccessNotice({ title }: { title?: string }) {
  if (await crmPageSelectTenantDenied()) return <CrmSelectTenant title={title} />;
  return <CrmPickOneCompany title={title} />;
}
