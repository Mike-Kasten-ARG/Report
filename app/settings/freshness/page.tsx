import DataFreshnessClient from "./DataFreshnessClient";

/** Chrome-first: header paints immediately; Neon watermarks load client-side. */
export default function DataFreshnessPage() {
  return (
    <div className="max-w-5xl">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Workspace</p>
      <h1 className="text-2xl font-bold text-white mb-1">Data freshness</h1>
      <p className="text-sm text-m-text-muted mb-6">
        When this tenant&apos;s Inform NTE extract last landed on Neon. Use it to trust dashboards after
        the nightly sync. Times are America/New_York.
      </p>
      <DataFreshnessClient />
    </div>
  );
}
