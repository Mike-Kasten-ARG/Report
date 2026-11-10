import type { Metadata } from "next";
import CollectionLettersChrome, { lettersBucketFromSearch, lettersCustomerFromSearch } from "./CollectionLettersChrome";
import CollectionLettersClient from "./CollectionLettersClient";
import CollectionsAccessGate from "../../components/collections/CollectionsAccessGate";
import CollectionsAskMikePanel from "../../components/CollectionsAskMikePanel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Collection Letters · Ask Mike Collections",
  description: "Assign collection letter types, print PDFs, or blast email one letter per customer.",
};

export default function CollectionLettersPage({
  searchParams,
}: {
  searchParams: { bucket?: string | string[]; aging?: string | string[]; customer?: string | string[] };
}) {
  const bucket = lettersBucketFromSearch(searchParams);
  const customer = lettersCustomerFromSearch(searchParams);
  return (
    <CollectionsAccessGate title="Collection Letters">
      <div>
        <CollectionsAskMikePanel />
        <CollectionLettersChrome bucket={bucket} customer={customer} />
        <CollectionLettersClient bucket={bucket} customer={customer} />
      </div>
    </CollectionsAccessGate>
  );
}
