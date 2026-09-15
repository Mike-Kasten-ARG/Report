export default function NoAccessPage() {
  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-bold text-white mb-2">No dashboards available</h1>
      <p className="text-sm text-m-text-muted">
        This account does not have access to any main tabs for the selected tenant. Ask a master user to
        grant tab access in User Master.
      </p>
    </div>
  );
}
