import { PICK_ONE_COMPANY } from "../../lib/tenantScopeConstants";
import PickOneTenantNotice from "../PickOneTenantNotice";

export default function CrmPickOneCompany({ title }: { title?: string }) {
  return <PickOneTenantNotice title={title} heading={PICK_ONE_COMPANY} testId="pick-one-company" />;
}
