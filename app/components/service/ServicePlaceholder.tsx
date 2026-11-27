/**
 * Placeholder body for a section another coder owns. Replace the page that renders this;
 * do not edit this component (A owns it).
 */
export default function ServicePlaceholder({
  title,
  owner,
  children,
}: {
  title: string;
  owner: string;
  children?: React.ReactNode;
}) {
  return (
    <div data-testid="service-placeholder">
      <h1 className="text-2xl font-bold text-m-text">{title}</h1>
      <div className="mt-6 rounded-lg border border-dashed border-m-border bg-m-card p-5">
        <p className="text-sm font-medium text-m-text">Being built</p>
        <p className="mt-1 text-sm text-m-text-muted">This section is in progress ({owner}).</p>
        {children}
      </div>
    </div>
  );
}
