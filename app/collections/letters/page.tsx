import type { Metadata } from "next";
import { UiEmpty } from "../../components/UiStates";
import { letterBucketFromSearch } from "../../lib/collections/routes";

export const metadata: Metadata = {
  title: "Letters · MCubed Collections",
  description: "Collection letters workspace.",
};

export const dynamic = "force-dynamic";

/**
 * Letters route stub. Coder 2 owns the letters workspace.
 * Aging drills land here with ?bucket=0-30|30-60|60-90|90-120|120+
 */
export default function CollectionsLettersPage({
  searchParams,
}: {
  searchParams: { bucket?: string | string[] };
}) {
  const bucket = letterBucketFromSearch(searchParams);

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed Collections</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Collection Letters</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          {bucket
            ? "Aging bucket filter is " + bucket + ". Letter queue and templates mount on this page."
            : "No aging bucket is selected. Open a bucket from the Aging Dashboard or pick a filter here."}
        </p>
      </div>
      <UiEmpty>
        {bucket ? "Letters for bucket " + bucket + " are not on this shell yet." : "Letters workspace is not on this shell yet."}
      </UiEmpty>
    </div>
  );
}
