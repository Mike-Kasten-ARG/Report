import type { Metadata } from "next";
import CollectionsAskMikePanel from "../../components/CollectionsAskMikePanel";
import LetterTypeMasterClient from "./LetterTypeMasterClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Letter type master · Ask Mike Collections",
  description: "Add, edit, and deactivate collection letter types and the template text PDF generation uses.",
};

export default function LetterTypeMasterPage() {
  return (
    <div>
      <CollectionsAskMikePanel />
      <LetterTypeMasterClient />
    </div>
  );
}
