import type { Metadata } from "next";
import CustomersList from "../../components/service/customers/CustomersList";

/** Replaces A's ServicePlaceholder for customers (owner: B). */

export const metadata: Metadata = {
  title: "Customers · AskMike Service",
  description: "Customers and service locations.",
};

export const dynamic = "force-dynamic";

export default function ServiceCustomersPage() {
  return (
    <div className="p-6">
      <CustomersList />
    </div>
  );
}
