import type { Metadata } from "next";
import CustomersList from "../../components/service/customers/CustomersList";
import { requireLiveSessionOrRedirect } from "../../lib/auth/requireProductPage";

export const metadata: Metadata = {
  title: "Customers · AskMike Service",
  description: "Customers and service locations.",
};

export const dynamic = "force-dynamic";

export default async function ServiceCustomersPage() {
  await requireLiveSessionOrRedirect();
  return (
    <div className="p-6">
      <CustomersList />
    </div>
  );
}
