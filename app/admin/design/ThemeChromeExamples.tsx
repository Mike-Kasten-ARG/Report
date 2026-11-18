import { CardEmpty, CardError, CardLoading, KpiCardSkeleton } from "../../components/chrome";
import BrandMark from "../../components/BrandMark";
import Icon, { IconWell } from "../../components/icons/Icon";
import { HIERARCHY_TOKEN_KEYS } from "../../lib/theme";

/**
 * Internal chrome gallery for Web Designer review. Must not render on
 * customer Workspace Themes — mount from master-only /admin/design.
 */
export default function ThemeChromeExamples() {
  return (
    <section aria-label="Hierarchy tokens">
      <p className="text-xs uppercase tracking-wide text-commentary mb-1">Scan tokens</p>
      <h2 className="text-xl font-semibold text-kpi-primary mb-2">2-second exec hierarchy</h2>
      <p className="text-sm text-commentary mb-4">
        Shared with the P0 loading/format/predict polish PR. Web Designer reviews these on Morning Brief,
        Home, and Invoice Overview.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {HIERARCHY_TOKEN_KEYS.map(function (token) {
          return (
            <div key={token} className="card-shell p-4">
              <p className="text-[11px] uppercase tracking-wide text-commentary">--{token}</p>
              <p
                className="mt-2 text-2xl font-semibold tabular-nums"
                style={{ color: "rgb(var(--" + token + "))" }}
              >
                1,284
              </p>
            </div>
          );
        })}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-2 text-[11px] uppercase tracking-wide text-commentary">Logo slots</p>
          <div className="flex flex-wrap items-end gap-4 rounded-xl border border-m-border bg-m-card/50 p-4">
            <BrandMark variant="sidebar" size="lg" alt="Sidebar mark" />
            <BrandMark variant="favicon" size="md" alt="Favicon" />
            <BrandMark variant="mono" size="md" alt="Mono" />
            <BrandMark variant="full" size="sm" alt="Full mark" />
          </div>
        </div>
        <div>
          <p className="mb-2 text-[11px] uppercase tracking-wide text-commentary">Icon family</p>
          <div className="flex flex-wrap gap-2 rounded-xl border border-m-border bg-m-card/50 p-4">
            <IconWell name="coffee" size={20} />
            <IconWell name="banknote" size={20} />
            <IconWell name="trophy" size={20} />
            <IconWell name="compass" size={20} />
            <IconWell name="shield" size={20} />
            <Icon name="sparkles" size={20} className="text-drill" />
          </div>
        </div>
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <KpiCardSkeleton tone="primary" />
        <CardLoading kicker="Forecasts — not facts" tone="forecast" rows={2} />
        <CardEmpty kicker="Needs attention" icon="circle-check">
          Nothing flashing on the exception list.
        </CardEmpty>
      </div>
      <div className="mt-4">
        <CardError error="Example error shell for P0 — structure stays up." />
      </div>
    </section>
  );
}
