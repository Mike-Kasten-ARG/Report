import { SERVICE_PRODUCT_NAME } from "../../lib/brand";

/**
 * Shown by app/service/layout.tsx while the schema probe fails (owner-setup.sql not applied,
 * or the app role lacks GRANTs). Masters only see this page, so listing table names is fine.
 */
export default function ServiceSetupNeeded({ missing, probeFailed = false }: { missing: string[]; probeFailed?: boolean }) {
  return (
    <div className="mx-auto max-w-3xl" data-testid="service-setup-needed">
      <h1 className="text-2xl font-bold text-m-text">{SERVICE_PRODUCT_NAME}</h1>
      <div className="mt-6 rounded-lg border border-m-border bg-m-card p-5">
        <p className="text-base font-semibold text-m-text">Setup needed</p>
        <p className="mt-2 text-sm text-m-text-muted">
          {probeFailed
            ? "We could not check the AskMike Service tables right now. Try again in a minute."
            : "The AskMike Service tables are not in this database yet. The database owner applies app/lib/service/owner-setup.sql once (with Mike's go-ahead); nothing is created automatically."}
        </p>
        {missing.length ? (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm text-m-text">
              {missing.length} table{missing.length === 1 ? "" : "s"} missing
            </summary>
            <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 font-mono text-xs text-m-text-muted sm:grid-cols-2">
              {missing.map(function (t) {
                return <li key={t}>{t}</li>;
              })}
            </ul>
          </details>
        ) : null}
      </div>
    </div>
  );
}
