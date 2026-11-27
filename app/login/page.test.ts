import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  AA_DARK_PRIMARY_FILL,
  blendHexOver,
  contrastOnHover,
  contrastRatio,
  primaryButtonPaint,
} from "../lib/theme/appearance";
import { COLOR_SCHEMES, LOGIN_GATE_TOKENS } from "../lib/theme/schemes";

const dir = dirname(fileURLToPath(import.meta.url));
const root = join(dir, "../..");

const SCHEMES: { id: string; tokens: (typeof LOGIN_GATE_TOKENS) }[] = [{ id: "login-gate", tokens: LOGIN_GATE_TOKENS }].concat(
  COLOR_SCHEMES.map(function (s) {
    return { id: s.id, tokens: s.tokens };
  })
);

test("login Sign in uses the primary-button token, not global bg-m-accent", function () {
  const page = readFileSync(join(dir, "page.tsx"), "utf8");
  const auth = readFileSync(join(root, "app/components/AuthScreen.tsx"), "utf8");
  const select = readFileSync(join(root, "app/login/select-tenant/page.tsx"), "utf8");
  const apply = readFileSync(join(root, "app/lib/theme/apply.ts"), "utf8");
  assert.match(page, /bg-m-btn-primary/);
  assert.match(page, /text-m-btn-primary-fg/);
  assert.match(page, /hover:opacity-90/);
  assert.match(page, /focus-visible:ring-m-accent\/70/);
  assert.doesNotMatch(page, /ring-m-btn-primary/);
  assert.doesNotMatch(page, /authButtonClass/);
  assert.doesNotMatch(page, /bg-m-accent/);
  assert.match(auth, /export const authButtonClass/);
  assert.match(auth, /bg-m-accent/);
  assert.match(select, /authButtonClass/);
  assert.match(apply, /applyLoginGateTheme/);
  assert.match(apply, /data-color-scheme", "login-gate"/);
});

test("login Sign in text-on-fill is AA for every scheme in Light and Dark, at rest and hover", function () {
  assert.equal(COLOR_SCHEMES.length, 11);
  assert.equal(SCHEMES.length, 12);
  assert.ok(
    COLOR_SCHEMES.some(function (s) {
      return s.id === "high-contrast";
    })
  );

  const paint = primaryButtonPaint(LOGIN_GATE_TOKENS);
  assert.equal(paint.bg.toLowerCase(), AA_DARK_PRIMARY_FILL);
  assert.equal(paint.fg.toLowerCase(), "#ffffff");

  const rest = contrastRatio(paint.fg, paint.bg);
  const hoverPage = contrastOnHover(paint.fg, paint.bg, LOGIN_GATE_TOKENS.dark);
  const hoverCard = contrastOnHover(paint.fg, paint.bg, LOGIN_GATE_TOKENS.card);
  assert.ok(rest >= 4.5, "login-gate rest " + rest.toFixed(2));
  assert.ok(hoverPage >= 4.5, "login-gate hover page " + hoverPage.toFixed(2));
  assert.ok(hoverCard >= 4.5, "login-gate hover card " + hoverCard.toFixed(2));

  const modes: Array<"light" | "dark"> = ["light", "dark"];
  for (let s = 0; s < SCHEMES.length; s++) {
    const scheme = SCHEMES[s];
    for (let m = 0; m < modes.length; m++) {
      const mode = modes[m];
      const label = scheme.id + " " + mode;
      // Login chrome stays on LOGIN_GATE_TOKENS in every scheme and appearance.
      const loginRest = contrastRatio(paint.fg, paint.bg);
      const loginHoverPage = contrastOnHover(paint.fg, paint.bg, LOGIN_GATE_TOKENS.dark);
      const loginHoverCard = contrastOnHover(paint.fg, paint.bg, LOGIN_GATE_TOKENS.card);
      assert.ok(loginRest >= 4.5, label + " rest " + loginRest.toFixed(2) + " " + paint.fg + " on " + paint.bg);
      assert.ok(loginHoverPage >= 4.5, label + " hover page " + loginHoverPage.toFixed(2));
      assert.ok(loginHoverCard >= 4.5, label + " hover card " + loginHoverCard.toFixed(2));
    }
  }

  const before = contrastRatio("#ffffff", LOGIN_GATE_TOKENS.accent);
  assert.ok(before < 4.5, "legacy white on #1E90FF must fail AA (got " + before.toFixed(2) + ")");
  assert.ok(contrastRatio("#ffffff", "#1E90FF") < 4.5);

  const ringAlpha = 0.7;
  const ring = LOGIN_GATE_TOKENS.accent;
  const ringOnCard = contrastRatio(blendHexOver(ring, LOGIN_GATE_TOKENS.card, ringAlpha), LOGIN_GATE_TOKENS.card);
  const ringOnPage = contrastRatio(blendHexOver(ring, LOGIN_GATE_TOKENS.dark, ringAlpha), LOGIN_GATE_TOKENS.dark);
  assert.ok(ringOnCard >= 3, "focus ring on card " + ringOnCard.toFixed(2));
  assert.ok(ringOnPage >= 3, "focus ring on page " + ringOnPage.toFixed(2));
  const badRingOnCard = contrastRatio(
    blendHexOver(AA_DARK_PRIMARY_FILL, LOGIN_GATE_TOKENS.card, ringAlpha),
    LOGIN_GATE_TOKENS.card
  );
  const badRingOnPage = contrastRatio(
    blendHexOver(AA_DARK_PRIMARY_FILL, LOGIN_GATE_TOKENS.dark, ringAlpha),
    LOGIN_GATE_TOKENS.dark
  );
  assert.ok(badRingOnCard < 3, "ring-m-btn-primary/70 on card must fail 1.4.11 (got " + badRingOnCard.toFixed(2) + ")");
  assert.ok(badRingOnPage < 3, "ring-m-btn-primary/70 on page must fail 1.4.11 (got " + badRingOnPage.toFixed(2) + ")");
});
