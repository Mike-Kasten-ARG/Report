import type { Metadata } from "next";
import CollectionsOverPromise from "../../components/CollectionsOverPromise";
import CollectionsPageFrame from "../../components/CollectionsPageFrame";

export const metadata: Metadata = {
  title: "Invoices exceeding promise · Ask Mike Collections",
  description: "Customers and invoices whose open AR exceeds the customer's promise-to-pay.",
};

export const dynamic = "force-dynamic";

export default function CollectionsOverPromisePage() {
  return (
    <CollectionsPageFrame title="Invoices exceeding promise">
      <CollectionsOverPromise />
    </CollectionsPageFrame>
  );
}
