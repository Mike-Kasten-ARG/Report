import type { Metadata } from "next";
import CustomerDetail from "../../../components/service/customers/CustomerDetail";
import { requireLiveSessionOrRedirect } from "../../../lib/auth/requireProductPage";

export const metadata: Metadata = {
  title: "Customer · AskMike Service",
};

export const dynamic = "force-dynamic";

export default async function ServiceCustomerDetailPage({ params }: { params: { id: string } }) {
  await requireLiveSessionOrRedirect();
  return (
    <div className="p-6">
      <CustomerDetail customerId={params.id} />
    </div>
  );
}
