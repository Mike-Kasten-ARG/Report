"use client";

import { useTheme } from "../../components/ThemeProvider";
import { DEFAULT_THEME_ID, type ColorScheme } from "../../lib/theme";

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
      <h1 className="text-2xl font-bold text-white mb-1">Themes</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Pick a color scheme for the dark BI shell. It applies immediately and is saved to your user
        account so it comes back after refresh.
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
    </div>
  );
}
