import type { Metadata } from "next";
import { UiEmpty } from "../../components/UiStates";

export const metadata: Metadata = {
  title: "Aging Dashboard · MCubed Collections",
  description: "Collections aging dashboard for open AR buckets.",
};

export const dynamic = "force-dynamic";

/**
 * Aging Dashboard route. Chrome/nav is CollectionsShell.
 * Replace this page body with the Aging UI (GET /api/collections/aging).
 * Bucket drills: collectionsLettersHref("0-30") → /collections/letters?bucket=0-30
 */
export default function CollectionsHomepage() {
  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed Collections</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Aging Dashboard</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          Open AR aging buckets (0–30, 30–60, 60–90, 90–120, 120+) mount on this page. Metrics appear when the
          aging API is connected.
        </p>
      </div>
      <UiEmpty>Aging bucket cards are not on this shell yet.</UiEmpty>
    </div>
  );
}
