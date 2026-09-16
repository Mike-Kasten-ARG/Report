import type { Metadata } from "next";
import CollectionLettersChrome, { lettersBucketFromSearch } from "./CollectionLettersChrome";
import CollectionLettersClient from "./CollectionLettersClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Collection Letters · MCubed Collections",
  description: "Assign collection letter types to open invoices and print PDFs.",
};

export default function CollectionLettersPage({
  searchParams,
}: {
  searchParams: { bucket?: string | string[]; aging?: string | string[] };
}) {
  const bucket = lettersBucketFromSearch(searchParams);
  return (
    <div>
      <CollectionLettersChrome bucket={bucket} />
      <CollectionLettersClient bucket={bucket} />
    </div>
  );
}
