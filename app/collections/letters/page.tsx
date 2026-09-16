import { Suspense } from "react";
import type { Metadata } from "next";
import CollectionLettersClient from "./CollectionLettersClient";
import { UiLoading } from "../../components/UiStates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Collection Letters · MCubed Collections",
  description: "Assign collection letter types to open invoices and print PDFs.",
};

export default function CollectionLettersPage() {
  return (
    <Suspense fallback={<UiLoading label="Loading collection letters" />}>
      <CollectionLettersClient />
    </Suspense>
  );
}
