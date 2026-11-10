import Link from "next/link";
import { SELECT_TENANT_PATH } from "../../lib/auth/selectTenantClientSession";
import PickOneTenantNotice from "../PickOneTenantNotice";

export default function CrmSelectTenant({ title }: { title?: string }) {
  return (
    <PickOneTenantNotice
      title={title}
      heading="Select a tenant"
      hint="Pick a tenant in the header, then refresh."
      testId="select-a-tenant"
    >
      <p className="mt-2 text-sm">
        <Link href={SELECT_TENANT_PATH} className="text-m-accent hover:underline">
          Open the tenant picker
        </Link>
      </p>
    </PickOneTenantNotice>
  );
}
