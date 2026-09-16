import { Suspense } from "react";
import type { Metadata } from "next";
import CollectionLettersClient from "./CollectionLettersClient";
import CollectionsAskMikePanel from "../../components/CollectionsAskMikePanel";
import { UiLoading } from "../../components/UiStates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Collection Letters · MCubed Collections",
  description: "Assign collection letter types to open invoices and print PDFs.",
};

export default function CollectionLettersPage() {
  return (
    <div>
      <CollectionsAskMikePanel />
      <Suspense fallback={<UiLoading label="Loading collection letters" />}>
        <CollectionLettersClient />
      </Suspense>
    </div>
  );
}
