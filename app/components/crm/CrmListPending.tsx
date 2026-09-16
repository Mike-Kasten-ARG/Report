/** Compact list placeholder — not a full-page hang spinner. */
export default function CrmListPending({ label }: { label: string }) {
  return (
    <div className="ui-card overflow-hidden" role="status" aria-live="polite" aria-label={label}>
      <div className="border-b border-m-border px-4 py-3">
        <p className="text-sm text-m-text-muted">{label}</p>
      </div>
      <div className="space-y-2 px-4 py-4">
        {[0, 1, 2, 3, 4].map(function (row) {
          return <div key={row} className="h-10 animate-pulse rounded-lg bg-white/[0.04]" />;
        })}
      </div>
    </div>
  );
}
