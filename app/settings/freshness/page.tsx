import DataFreshnessClient from "./DataFreshnessClient";

/** Chrome-first: header paints immediately; Neon watermarks load client-side. */
export default function DataFreshnessPage() {
  return (
    <div className="max-w-5xl">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Workspace</p>
      <h1 className="text-2xl font-bold text-white mb-1">Import Health</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Ask Mike BI and Ask Mike CRM health are scored separately. Overall uses licensed,
        configured products only — empty CRM INFORM / nte_customer does not fail BI when CRM is
        not licensed or not configured. Times are America/New_York. Data freshness coaches
        already know lives on this same page.
      </p>
      <DataFreshnessClient />
    </div>
  );
}
