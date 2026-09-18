import type { Metadata } from "next";
import CollectionsOverPromise from "../../components/CollectionsOverPromise";
import CollectionsPageFrame from "../../components/CollectionsPageFrame";

export const metadata: Metadata = {
  title: "Over-promise · Ask Mike Collections",
  description: "Invoices whose open AR exceeds related promise-to-pay, including broken PTPs.",
};

export const dynamic = "force-dynamic";

export default function CollectionsOverPromisePage() {
  return (
    <CollectionsPageFrame>
      <CollectionsOverPromise />
    </CollectionsPageFrame>
  );
}
