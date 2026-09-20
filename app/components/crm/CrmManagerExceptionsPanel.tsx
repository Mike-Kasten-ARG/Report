import Link from "next/link";
import type { CrmInactivityPayload } from "../../lib/crm/inactivityExceptionsModel";
import { CRM_COACHING_HREF } from "../../lib/crm/nav";

export default function CrmManagerExceptionsPanel({
  data,
  error,
}: {
  data?: CrmInactivityPayload | null;
  error?: string;
}) {
  const inactive = data && Array.isArray(data.inactive) ? data.inactive : [];
  const emptyCopy = data && data.emptyCopy;
  const weekLabel = data && data.weekLabel ? data.weekLabel : "";
  const timezone = data && data.timezone ? data.timezone : "";
  const countLabel =
    data && data.salespersonCount
      ? inactive.length + " of " + data.salespersonCount + (data.salespersonCount === 1 ? " salesperson" : " salespeople")
      : "";

  return (
    <section
      aria-label="Manager exceptions"
      data-testid="crm-manager-exceptions"
      className="rounded-2xl border border-m-accent-2/40 bg-m-card/90 p-4 shadow-[0_0_24px_rgba(56,189,248,0.06)]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-m-accent-2">Manager exceptions</p>
        {countLabel ? <p className="text-xs tabular-nums text-m-text-muted">{countLabel}</p> : null}
      </div>
      <h2 className="mt-1 text-lg font-semibold tracking-tight text-white">No activity this week</h2>
      {weekLabel ? (
        <p className="mt-1 text-xs leading-relaxed text-m-text-muted">
          {weekLabel}
          {timezone ? " · " + timezone.replace(/_/g, " ") : ""}
        </p>
      ) : null}

      {error ? (
        <p className="mt-3 text-sm text-amber-200" role="status">
          {error}
        </p>
      ) : null}

      {!error && emptyCopy ? (
        <div className="mt-3">
          <p className="text-sm font-medium text-white">{emptyCopy.title}</p>
          <p className="mt-1 text-sm leading-relaxed text-m-text-muted">{emptyCopy.body}</p>
        </div>
      ) : null}

      {!error && inactive.length ? (
        <ul className="mt-3 space-y-2">
          {inactive.map(function (row) {
            const codes = row.slsman && row.slsman.length ? row.slsman.join(" · ") : "";
            return (
              <li
                key={row.userId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-m-border bg-m-dark/40 px-3 py-2.5"
              >
                <span className="text-sm font-medium text-white">{row.username}</span>
                {codes ? <span className="text-xs font-medium uppercase tracking-wide text-m-text-muted">{codes}</span> : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <p className="mt-4">
        <Link
          href={CRM_COACHING_HREF}
          className="inline-flex min-h-10 items-center rounded-full border border-m-accent/40 bg-m-dark/60 px-3.5 text-sm font-medium text-white hover:border-m-accent hover:bg-m-card"
        >
          Open coaching workspace
        </Link>
      </p>
    </section>
  );
}
