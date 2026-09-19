import DataFreshnessClient from "./DataFreshnessClient";

/** Chrome-first: header paints immediately; Neon watermarks load client-side. */
export default function DataFreshnessPage() {
  return (
    <div className="max-w-5xl">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Workspace</p>
      <h1 className="text-2xl font-bold text-white mb-1">Import health</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Whether this tenant&apos;s Inform NTE extract is healthy, stale, failed, partial, running, or
        queued — plus read-only reconciliation of expected tables and key coverage. Times are
        America/New_York. Data freshness coaches already know lives on this same page.
      </p>
      <DataFreshnessClient />
    </div>
  );
}
