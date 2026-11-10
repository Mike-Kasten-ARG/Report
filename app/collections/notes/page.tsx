import type { Metadata } from "next";
import { Suspense } from "react";
import CollectionsAccessGate from "../../components/collections/CollectionsAccessGate";
import CollectionsAskMikePanel from "../../components/CollectionsAskMikePanel";
import CollectionNotesClient from "./CollectionNotesClient";

export const metadata: Metadata = {
  title: "Notes · Ask Mike Collections",
  description: "Promise notes and collection call logs.",
};

export const dynamic = "force-dynamic";

export default function CollectionNotesPage() {
  return (
    <CollectionsAccessGate title="Notes">
      <div>
        <CollectionsAskMikePanel />
        <Suspense fallback={null}>
          <CollectionNotesClient />
        </Suspense>
      </div>
    </CollectionsAccessGate>
  );
}
