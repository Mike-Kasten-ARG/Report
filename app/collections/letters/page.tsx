import { Suspense } from "react";
import type { Metadata } from "next";
import CollectionLettersClient from "./CollectionLettersClient";
import { UiLoading } from "../../components/UiStates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Collection Letters · MCubed Collections",
  description: "Assign collection letter types to open invoices and print PDFs.",
};

function LettersChromeFallback() {
  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed Collections</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Collection letters</h1>
      </div>
      <UiLoading label="Loading collection letters" />
    </div>
  );
}

export default function CollectionLettersPage() {
  return (
    <Suspense fallback={<LettersChromeFallback />}>
      <CollectionLettersClient />
    </Suspense>
  );
}
