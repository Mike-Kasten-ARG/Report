import type { Metadata } from "next";
import { Suspense } from "react";
import CollectionsAskMikePanel from "../../components/CollectionsAskMikePanel";
import CollectionNotesClient from "./CollectionNotesClient";

export const metadata: Metadata = {
  title: "Notes · Ask Mike Collections",
  description: "Promise notes and collection call logs.",
};

export const dynamic = "force-dynamic";

export default function CollectionNotesPage() {
  return (
    <div>
      <CollectionsAskMikePanel />
      <Suspense fallback={null}>
        <CollectionNotesClient />
      </Suspense>
    </div>
  );
}
