export default function JobTabSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="animate-pulse space-y-3 rounded-xl border border-m-border bg-m-card p-6"
    >
      <div className="h-4 w-40 rounded bg-slate-200 dark:bg-white/10" />
      <div className="h-24 rounded bg-slate-200 dark:bg-white/10" />
      <p className="sr-only">{label}</p>
    </div>
  );
}
