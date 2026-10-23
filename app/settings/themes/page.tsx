"use client";

import { useTheme } from "../../components/ThemeProvider";
import { CardEmpty, CardError, CardLoading, KpiCardSkeleton } from "../../components/chrome";
import BrandMark from "../../components/BrandMark";
import Icon, { IconWell } from "../../components/icons/Icon";
import ThemeToggle from "../../components/ThemeToggle";
import { DEFAULT_THEME_ID, HIERARCHY_TOKEN_KEYS, type ColorScheme } from "../../lib/theme";

function Swatch({ scheme }: { scheme: ColorScheme }) {
  const t = scheme.tokens;
  return (
    <div className="flex h-10 overflow-hidden rounded-md border border-m-border" aria-hidden="true">
      <span className="flex-1" style={{ background: t.dark }} />
      <span className="flex-1" style={{ background: t.card }} />
      <span className="flex-1" style={{ background: t.muted }} />
      <span className="flex-1" style={{ background: t.accent }} />
    </div>
  );
}

export default function ThemesPage() {
  const { themeId, schemes, setTheme, saving } = useTheme();

  return (
    <div className="max-w-5xl">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Workspace</p>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-m-text">Themes</h1>
        <ThemeToggle className="w-auto" />
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        Pick a color scheme for the BI shell. It applies immediately and is saved to your user
        account so it comes back after refresh. Light or dark appearance is a separate control in
        the header and user menu — it stays on this device only.
        {saving ? <span className="ml-2 text-m-accent">Saving…</span> : null}
      </p>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {schemes.map(function (scheme) {
          const selected = scheme.id === themeId;
          const isDefault = scheme.id === DEFAULT_THEME_ID;
          return (
            <button
              key={scheme.id}
              type="button"
              onClick={function () {
                setTheme(scheme.id);
              }}
              aria-pressed={selected}
              className={
                "text-left rounded-lg p-4 min-h-11 border transition-colors focus:outline-none focus:ring-2 focus:ring-m-accent " +
                (selected
                  ? "bg-m-card border-m-accent ring-1 ring-m-accent"
                  : "bg-m-card/60 border-m-border hover:border-m-accent/50")
              }
            >
              <Swatch scheme={scheme} />
              <div className="mt-3 flex items-start justify-between gap-2">
                <p className="font-semibold text-white">{scheme.name}</p>
                {selected ? (
                  <span className="shrink-0 text-[11px] uppercase tracking-wide text-m-on-accent bg-m-accent px-2 py-0.5 rounded">
                    Active
                  </span>
                ) : isDefault ? (
                  <span className="shrink-0 text-[11px] uppercase tracking-wide text-m-text-muted border border-m-border px-2 py-0.5 rounded">
                    Default
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-m-text-muted">{scheme.description}</p>
            </button>
          );
        })}
      </div>

      <section className="mt-12" aria-label="Hierarchy tokens">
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
    </div>
  );
}
