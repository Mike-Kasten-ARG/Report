"use client";

import { useTheme } from "../../components/ThemeProvider";
import {
  DEFAULT_THEME_ID,
  LIGHT_THEME_TOKENS,
  type ThemeTokens,
} from "../../lib/theme";

function Swatch({ tokens }: { tokens: ThemeTokens }) {
  return (
    <div className="flex h-10 overflow-hidden rounded-md border border-m-border" aria-hidden="true">
      <span className="flex-1" style={{ background: tokens.dark }} />
      <span className="flex-1" style={{ background: tokens.card }} />
      <span className="flex-1" style={{ background: tokens.muted }} />
      <span className="flex-1" style={{ background: tokens.accent }} />
    </div>
  );
}

function ThemeCard({
  name,
  description,
  tokens,
  selected,
  isDefault,
  onSelect,
}: {
  name: string;
  description: string;
  tokens: ThemeTokens;
  selected: boolean;
  isDefault?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={
        "text-left rounded-lg p-4 min-h-11 border transition-colors focus:outline-none focus:ring-2 focus:ring-m-accent " +
        (selected
          ? "bg-m-card border-m-accent ring-1 ring-m-accent"
          : "bg-m-card/60 border-m-border hover:border-m-accent/50")
      }
    >
      <Swatch tokens={tokens} />
      <div className="mt-3 flex items-start justify-between gap-2">
        <p className="font-semibold text-m-text">{name}</p>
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
      <p className="mt-1 text-sm text-m-text-muted">{description}</p>
    </button>
  );
}

export default function ThemesPage() {
  const { themeId, schemes, appearance, setTheme, setAppearance, saving } = useTheme();
  const lightSelected = appearance === "light";

  return (
    <div className="max-w-5xl">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Workspace</p>
      <h1 className="text-2xl font-bold text-m-text mb-1">Themes</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Pick a theme for the BI shell. Color schemes apply immediately and are saved to your user
        account so they come back after refresh. Light is saved on this device only.
        {saving ? <span className="ml-2 text-m-accent">Saving…</span> : null}
      </p>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <ThemeCard
          name="Light"
          description="Light chrome for the BI shell. Your current color accents stay. Saved on this device."
          tokens={LIGHT_THEME_TOKENS}
          selected={lightSelected}
          onSelect={function () {
            setAppearance("light");
          }}
        />
        {schemes.map(function (scheme) {
          return (
            <ThemeCard
              key={scheme.id}
              name={scheme.name}
              description={scheme.description}
              tokens={scheme.tokens}
              selected={!lightSelected && scheme.id === themeId}
              isDefault={scheme.id === DEFAULT_THEME_ID}
              onSelect={function () {
                setTheme(scheme.id);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
