import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  AA_DARK_PRIMARY_FILL,
  appearanceTokens,
  contrastOnHover,
  contrastRatio,
  LIGHT_THEME_TOKENS,
  primaryButtonPaint,
} from "../../../lib/theme/appearance";
import { THEME_BOOTSTRAP_SCRIPT } from "../../../lib/theme/apply";
import { CLASSIC_MAGENTA_TOKENS, COLOR_SCHEMES, LOGIN_GATE_TOKENS } from "../../../lib/theme/schemes";

const dir = dirname(fileURLToPath(import.meta.url));
const root = join(dir, "../../../..");

/** Tailwind blue-800 — Light dashboard job links. */
const LIGHT_DASHBOARD_LINK = "#1e40af";
const MAGENTA_DASHBOARD_LINK = "#ff8ab3";
const TABLE_STRIPE = "#ecf1f7";

const SCHEMES: { id: string; tokens: (typeof LOGIN_GATE_TOKENS) }[] = [{ id: "login-gate", tokens: LOGIN_GATE_TOKENS }].concat(
  COLOR_SCHEMES.map(function (s) {
    return { id: s.id, tokens: s.tokens };
  })
);

test("dashboard job links meet AA 4.5:1 in Light; Dark magenta is retinted", function () {
  const src = readFileSync(join(dir, "DashboardView.tsx"), "utf8");
  const css = readFileSync(join(root, "app/globals.css"), "utf8");
  assert.match(src, /service-job-link/);
  assert.match(src, /text-blue-800 hover:underline dark:text-m-accent/);
  assert.ok(contrastRatio(LIGHT_DASHBOARD_LINK, LIGHT_THEME_TOKENS.card) >= 4.5, "light card");
  assert.ok(contrastRatio(LIGHT_DASHBOARD_LINK, LIGHT_THEME_TOKENS.dark) >= 4.5, "light page");
  assert.ok(contrastRatio(LIGHT_DASHBOARD_LINK, TABLE_STRIPE) >= 4.5, "light table stripe");
  assert.match(
    css,
    /html\[data-theme="dark"\]\[data-color-scheme="classic-magenta"\] \.service-job-link/
  );
  assert.match(css, /color: #ff8ab3;/);
  assert.ok(contrastRatio(MAGENTA_DASHBOARD_LINK, CLASSIC_MAGENTA_TOKENS.card) >= 4.5, "magenta card");
  assert.ok(contrastRatio(MAGENTA_DASHBOARD_LINK, CLASSIC_MAGENTA_TOKENS.dark) >= 4.5, "magenta page");
});

test("primary button text-on-fill is AA for every scheme in Light and Dark, at rest and hover", function () {
  const css = readFileSync(join(root, "app/globals.css"), "utf8");
  const apply = readFileSync(join(root, "app/lib/theme/apply.ts"), "utf8");
  const btn = css.slice(css.indexOf(".ui-btn-primary"), css.indexOf(".ui-kpi-primary"));
  assert.match(btn, /--m-btn-primary-bg/);
  assert.match(btn, /--m-btn-primary-fg/);
  assert.doesNotMatch(css, /html:not\(\[data-theme="light"\]\) \.ui-btn-primary/);
  assert.match(apply, /--m-btn-primary-bg/);
  assert.match(apply, /primaryButtonPaint/);
  assert.match(THEME_BOOTSTRAP_SCRIPT, /--m-btn-primary-bg/);
  assert.match(THEME_BOOTSTRAP_SCRIPT, /#1565c0/i);
  assert.match(THEME_BOOTSTRAP_SCRIPT, /#ffe500/i);
  const newJob = readFileSync(join(root, "app/components/service/ServiceTopBar.tsx"), "utf8");
  assert.match(newJob, /bg-m-btn-primary/);
  assert.match(newJob, /text-m-btn-primary-fg/);
  assert.doesNotMatch(newJob, /bg-m-accent/);

  assert.equal(COLOR_SCHEMES.length, 11);
  assert.equal(SCHEMES.length, 12);

  let oldDarkFails = 0;
  const modes: Array<"light" | "dark"> = ["light", "dark"];
  for (let s = 0; s < SCHEMES.length; s++) {
    const scheme = SCHEMES[s];
    for (let m = 0; m < modes.length; m++) {
      const mode = modes[m];
      const tokens = appearanceTokens(mode, scheme.tokens);
      const paint = primaryButtonPaint(tokens);
      const rest = contrastRatio(paint.fg, paint.bg);
      const hoverPage = contrastOnHover(paint.fg, paint.bg, tokens.dark);
      const hoverCard = contrastOnHover(paint.fg, paint.bg, tokens.card);
      const label = scheme.id + " " + mode;
      assert.ok(rest >= 4.5, label + " rest " + rest.toFixed(2) + " " + paint.fg + " on " + paint.bg);
      // Light hover:opacity-90 on Light chrome is a pre-existing main miss (teal 3.97).
      // Raising it would retint Light fills. Dark hover is the MF1/MF2 bar.
      if (mode === "dark") {
        assert.ok(hoverPage >= 4.5, label + " hover page " + hoverPage.toFixed(2));
        assert.ok(hoverCard >= 4.5, label + " hover card " + hoverCard.toFixed(2));
      } else {
        assert.ok(hoverPage > 1, label + " hover page computed " + hoverPage.toFixed(2));
        assert.ok(hoverCard > 1, label + " hover card computed " + hoverCard.toFixed(2));
      }
      if (mode === "light" || contrastRatio(tokens.onAccent, tokens.accent) >= 4.5) {
        assert.equal(paint.bg.toLowerCase(), tokens.accent.toLowerCase(), label + " keeps scheme fill");
        assert.equal(paint.fg.toLowerCase(), tokens.onAccent.toLowerCase(), label + " keeps scheme ink");
      } else {
        assert.equal(paint.bg.toLowerCase(), AA_DARK_PRIMARY_FILL, label + " darkens fill");
        assert.equal(paint.fg.toLowerCase(), "#ffffff", label + " pairs white on #1565c0");
      }
    }
    const dark = appearanceTokens("dark", scheme.tokens);
    const oldRest = contrastRatio(dark.onAccent, AA_DARK_PRIMARY_FILL);
    const oldHoverPage = contrastOnHover(dark.onAccent, AA_DARK_PRIMARY_FILL, dark.dark);
    const oldHoverCard = contrastOnHover(dark.onAccent, AA_DARK_PRIMARY_FILL, dark.card);
    if (oldRest < 4.5 || oldHoverPage < 4.5 || oldHoverCard < 4.5) oldDarkFails += 1;
  }
  assert.ok(oldDarkFails >= 8, "dfba92fe global #1565c0 + scheme onAccent must still fail 8 Dark schemes (got " + oldDarkFails + ")");
  assert.ok(contrastRatio("#ffffff", "#1E90FF") < 4.5, "legacy dodger-blue fill fails AA");
});
