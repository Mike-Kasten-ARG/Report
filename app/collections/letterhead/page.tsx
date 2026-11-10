import type { Metadata } from "next";
import Link from "next/link";
import CollectionsAccessGate from "../../components/collections/CollectionsAccessGate";
import CollectionsAskMikePanel from "../../components/CollectionsAskMikePanel";
import LetterheadSettingsForm from "../../components/collections/LetterheadSettingsForm";
import { COLLECTIONS_LETTER_TYPES_HREF, COLLECTIONS_LETTERS_HREF } from "../../lib/collections/routes";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Document settings · Ask Mike Collections",
  description: "Company letterhead logo and sender name for collection letter PDFs.",
};

export default function LetterheadSettingsPage() {
  return (
    <CollectionsAccessGate title="Document settings">
      <div>
        <CollectionsAskMikePanel />
        <div className="mb-6">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike Collections</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Document settings</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
            Company letterhead for the collection letter document. Upload or replace the logo, set the sender company,
            then print from Letters. Template wording lives on{" "}
            <Link href={COLLECTIONS_LETTER_TYPES_HREF} className="text-m-accent-2 underline-offset-2 hover:underline">
              Letter types
            </Link>
            .
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={COLLECTIONS_LETTER_TYPES_HREF} className="ui-btn px-3 text-xs">
              Letter type master
            </Link>
            <Link href={COLLECTIONS_LETTERS_HREF} className="ui-btn px-3 text-xs">
              Collection letters
            </Link>
          </div>
        </div>
        <LetterheadSettingsForm />
      </div>
    </CollectionsAccessGate>
  );
}
