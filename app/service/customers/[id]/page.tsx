import type { Metadata } from "next";
import CustomerDetail from "../../../components/service/customers/CustomerDetail";

export const metadata: Metadata = {
  title: "Customer · AskMike Service",
};

export const dynamic = "force-dynamic";

export default function ServiceCustomerDetailPage({ params }: { params: { id: string } }) {
  return (
    <div className="p-6">
      <CustomerDetail customerId={params.id} />
    </div>
  );
}
