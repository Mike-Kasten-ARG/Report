import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { appearanceTokens, contrastRatio, LIGHT_THEME_TOKENS } from "../../../lib/theme/appearance";
import { COLOR_SCHEMES } from "../../../lib/theme/schemes";
import { JOB_STATUSES } from "../../../lib/service/types";
import {
  colorWithFallback,
  hslToHex,
  mixHex,
  statusHex,
  SVC_DARK,
  SVC_LIGHT,
  SVC_STATUS_TONES,
  TECH_AVATAR_LIGHTNESS,
  TECH_AVATAR_SATURATION,
} from "./statusColors";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "serviceJobs.css"), "utf8");
const jobHeader = readFileSync(join(here, "JobHeader.tsx"), "utf8");

function block(src: string, startNeedle: string, endNeedle: string) {
  const start = src.indexOf(startNeedle);
  assert.ok(start >= 0, startNeedle);
  const end = src.indexOf(endNeedle, start + startNeedle.length);
  return src.slice(start, end < 0 ? src.length : end);
}

function vars(blockSrc: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /--svc-[a-z-]+:\s*(#[0-9a-fA-F]{6})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(blockSrc))) out[m[0].slice(0, m[0].indexOf(":"))] = m[1];
  return out;
}

test("CSS palette matches the TS module", function () {
  const dark = vars(block(css, ":root,", "html[data-theme=\"light\"]"));
  const light = vars(block(css, "html[data-theme=\"light\"]", ".svc-chip"));
  const tones = Object.keys(SVC_DARK) as (keyof typeof SVC_DARK)[];
  for (let i = 0; i < tones.length; i++) {
    const tone = tones[i];
    const key = tone === "warn" || tone === "bad" ? "--svc-" + tone : "--svc-st-" + tone;
    assert.equal(dark[key].toLowerCase(), SVC_DARK[tone].toLowerCase(), "dark " + key);
    assert.equal(light[key].toLowerCase(), SVC_LIGHT[tone].toLowerCase(), "light " + key);
  }
});

test("WCAG 4.5:1 for status colors on 10% tint including striped Light rows", function () {
  const lightStripe = mixHex(LIGHT_THEME_TOKENS.dark, LIGHT_THEME_TOKENS.card, 0.4);
  const lightNavyStripe = mixHex("#1e3348", LIGHT_THEME_TOKENS.card, 0.15);
  for (let i = 0; i < JOB_STATUSES.length; i++) {
    const status = JOB_STATUSES[i];
    const darkHex = statusHex(status, "dark");
    const lightHex = statusHex(status, "light");
    const darkBg = mixHex(darkHex, "#121a28", 0.1);
    const lightBg = mixHex(lightHex, "#ffffff", 0.1);
    const lightPage = mixHex(lightHex, LIGHT_THEME_TOKENS.dark, 0.1);
    const lightOdd = mixHex(lightHex, lightStripe, 0.1);
    const lightNavy = mixHex(lightHex, lightNavyStripe, 0.1);
    assert.ok(contrastRatio(darkHex, darkBg) >= 4.5, status + " dark " + contrastRatio(darkHex, darkBg).toFixed(2));
    assert.ok(contrastRatio(lightHex, lightBg) >= 4.5, status + " light card " + contrastRatio(lightHex, lightBg).toFixed(2));
    assert.ok(contrastRatio(lightHex, lightPage) >= 4.5, status + " light page " + contrastRatio(lightHex, lightPage).toFixed(2));
    assert.ok(contrastRatio(lightHex, lightOdd) >= 4.5, status + " light stripe " + contrastRatio(lightHex, lightOdd).toFixed(2));
    assert.ok(contrastRatio(lightHex, lightNavy) >= 4.5, status + " light navy stripe " + contrastRatio(lightHex, lightNavy).toFixed(2));
  }
  assert.ok(contrastRatio(SVC_DARK.warn, mixHex(SVC_DARK.warn, "#121a28", 0.1)) >= 4.5);
  assert.ok(contrastRatio(SVC_LIGHT.warn, mixHex(SVC_LIGHT.warn, "#ffffff", 0.1)) >= 4.5);
  assert.equal(SVC_STATUS_TONES.scheduled, "scheduled");
  assert.match(colorWithFallback("scheduled"), /#2b5a9c/);
});

test("hours-band and off-hours tints keep muted and body text at ≥4.5 for 11 schemes × 2 themes", function () {
  assert.equal(COLOR_SCHEMES.length, 11);
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    const scheme = COLOR_SCHEMES[i];
    const modes: Array<"light" | "dark"> = ["light", "dark"];
    for (let m = 0; m < modes.length; m++) {
      const tokens = appearanceTokens(modes[m], scheme.tokens);
      const hoursBand = mixHex(tokens.accent, tokens.card, 0.08);
      const offHours = mixHex(tokens.border, tokens.card, 0.35);
      const mutedOnBand = contrastRatio(tokens.muted, hoursBand);
      const textOnBand = contrastRatio(tokens.text, hoursBand);
      const mutedOnOff = contrastRatio(tokens.muted, offHours);
      const textOnOff = contrastRatio(tokens.text, offHours);
      assert.ok(mutedOnBand >= 4.5, scheme.id + " " + modes[m] + " muted on hours band " + mutedOnBand.toFixed(2));
      assert.ok(textOnBand >= 4.5, scheme.id + " " + modes[m] + " text on hours band " + textOnBand.toFixed(2));
      assert.ok(mutedOnOff >= 4.5, scheme.id + " " + modes[m] + " muted on off-hours " + mutedOnOff.toFixed(2));
      assert.ok(textOnOff >= 4.5, scheme.id + " " + modes[m] + " text on off-hours " + textOnOff.toFixed(2));
    }
  }
  assert.match(css, /--m-accent-hex, #0b57d0/);
  assert.match(css, /--m-border-hex, #1e3348/);
  assert.match(css, /--m-card-hex, #121a28/);
  assert.doesNotMatch(css, /fill="var\(/);
  const cueBlock = block(css, ".svc-offhours-cue {", ".svc-offhours-cue-before");
  assert.match(cueBlock, /background:\s*var\(--m-card-hex, #121a28\)/);
  assert.match(cueBlock, /color:\s*var\(--m-text-hex, #ffffff\)/);
  assert.match(cueBlock, /border:\s*1px solid var\(--m-text-hex, #102033\)/);
  assert.match(cueBlock, /position:\s*static/);
  assert.doesNotMatch(cueBlock, /position:\s*absolute/);
  assert.match(css, /\.svc-offhours-cue-strip \{/);
  assert.match(css, /min-height:\s*40px/);
  const ringBlock = block(css, ".svc-offhours-cue:focus-visible {", ".svc-offhours-cue-narrow");
  assert.match(ringBlock, /outline:\s*2px solid var\(--m-text-hex, #102033\)/);
  assert.doesNotMatch(ringBlock, /--m-accent-hex/);
  assert.match(css, /@media \(max-width: 640px\)/);
  const narrowRule = block(css, "@media (max-width: 640px) {", ".svc-hours-band");
  assert.match(narrowRule, /\.svc-offhours-cue-narrow \{\s*display:\s*inline;/);
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    const scheme = COLOR_SCHEMES[i];
    const modes: Array<"light" | "dark"> = ["light", "dark"];
    for (let m = 0; m < modes.length; m++) {
      const tokens = appearanceTokens(modes[m], scheme.tokens);
      const ratio = contrastRatio(tokens.text, tokens.card);
      assert.ok(ratio >= 4.5, scheme.id + " " + modes[m] + " cue text on solid card " + ratio.toFixed(2));
      const hoursBand = mixHex(tokens.accent, tokens.card, 0.08);
      const ringOnCard = contrastRatio(tokens.text, tokens.card);
      const ringOnBand = contrastRatio(tokens.text, hoursBand);
      assert.ok(ringOnCard >= 3, scheme.id + " " + modes[m] + " cue ring on card " + ringOnCard.toFixed(2));
      assert.ok(ringOnBand >= 3, scheme.id + " " + modes[m] + " cue ring on band " + ringOnBand.toFixed(2));
    }
  }
});

test("off-hours cue buttons pin pointer-events: auto while the strip is none", function () {
  const stripBlock = block(css, ".svc-offhours-cue-strip {", ".svc-offhours-cue-slot");
  assert.match(stripBlock, /pointer-events:\s*none/);
  const cueBlock = block(css, ".svc-offhours-cue {", ".svc-offhours-cue-before");
  assert.match(cueBlock, /pointer-events:\s*auto/);
  assert.doesNotMatch(cueBlock, /pointer-events:\s*none/);
});

test("JobBlock focus-visible ring is theme text at ≥3.0 on card and hours band for 11 schemes × 2 themes", function () {
  const jobHeaderSrc = readFileSync(join(here, "../dispatch/JobBlock.tsx"), "utf8");
  assert.match(jobHeaderSrc, /svc-job-block/);
  const ringBlock = block(css, ".svc-job-block:focus-visible {", ".svc-tech-sticky");
  assert.match(ringBlock, /outline:\s*2px solid var\(--m-text-hex, #102033\)/);
  assert.match(ringBlock, /outline-offset:\s*2px/);
  assert.equal(COLOR_SCHEMES.length, 11);
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    const scheme = COLOR_SCHEMES[i];
    const modes: Array<"light" | "dark"> = ["light", "dark"];
    for (let m = 0; m < modes.length; m++) {
      const tokens = appearanceTokens(modes[m], scheme.tokens);
      const hoursBand = mixHex(tokens.accent, tokens.card, 0.08);
      const onCard = contrastRatio(tokens.text, tokens.card);
      const onBand = contrastRatio(tokens.text, hoursBand);
      assert.ok(onCard >= 3, scheme.id + " " + modes[m] + " job ring on card " + onCard.toFixed(2));
      assert.ok(onBand >= 3, scheme.id + " " + modes[m] + " job ring on band " + onBand.toFixed(2));
    }
  }
});

test("cue pill border is ≥3:1 against the page for 11 schemes × Light/Dark", function () {
  const cueBlock = block(css, ".svc-offhours-cue {", ".svc-offhours-cue-before");
  assert.match(cueBlock, /border:\s*1px solid var\(--m-text-hex, #102033\)/);
  assert.doesNotMatch(cueBlock, /border:\s*1px solid var\(--m-border-hex/);
  assert.equal(COLOR_SCHEMES.length, 11);
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    const scheme = COLOR_SCHEMES[i];
    const modes: Array<"light" | "dark"> = ["light", "dark"];
    for (let m = 0; m < modes.length; m++) {
      const tokens = appearanceTokens(modes[m], scheme.tokens);
      const ratio = contrastRatio(tokens.text, tokens.dark);
      assert.ok(ratio >= 3, scheme.id + " " + modes[m] + " cue border on page " + ratio.toFixed(2));
    }
  }
});

test("spill-in notch is ≥3:1 on the card for 11 schemes × Light/Dark", function () {
  const notch = block(css, ".svc-job-spillin {", ".svc-job-spillin.svc-job-continues-before::before");
  assert.match(notch, /box-shadow:\s*inset 4px 0 0 var\(--m-text-hex, #102033\)/);
  assert.doesNotMatch(notch, /--m-border-hex/);
  assert.equal(COLOR_SCHEMES.length, 11);
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    const scheme = COLOR_SCHEMES[i];
    const modes: Array<"light" | "dark"> = ["light", "dark"];
    for (let m = 0; m < modes.length; m++) {
      const tokens = appearanceTokens(modes[m], scheme.tokens);
      const ratio = contrastRatio(tokens.text, tokens.card);
      assert.ok(ratio >= 3, scheme.id + " " + modes[m] + " spill-in notch on card " + ratio.toFixed(2));
    }
  }
});

test("spill-in continue fade starts after the 4px notch", function () {
  const fade = block(css, ".svc-job-spillin.svc-job-continues-before::before {", ".svc-job-block:focus-visible");
  assert.match(fade, /left:\s*4px/);
  assert.doesNotMatch(fade, /left:\s*0/);
  assert.doesNotMatch(fade, /display:\s*none/);
  const generic = block(css, "\n.svc-job-continues-before::before {", ".svc-job-continues-after::after");
  assert.match(generic, /left:\s*0/);
});

test("accent-tint chips use theme text at ≥4.5 on 12% tint for 11 schemes × 2 themes", function () {
  assert.equal(COLOR_SCHEMES.length, 11);
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    const scheme = COLOR_SCHEMES[i];
    const modes: Array<"light" | "dark"> = ["light", "dark"];
    for (let m = 0; m < modes.length; m++) {
      const tokens = appearanceTokens(modes[m], scheme.tokens);
      const tint = mixHex(tokens.accent, tokens.card, 0.12);
      const ratio = contrastRatio(tokens.text, tint);
      assert.ok(
        ratio >= 4.5,
        scheme.id + " " + modes[m] + " text on 12% tint " + ratio.toFixed(2)
      );
      const overlapTint = mixHex(modes[m] === "light" ? SVC_LIGHT.bad : SVC_DARK.bad, tokens.card, 0.12);
      const overlapRatio = contrastRatio(tokens.text, overlapTint);
      assert.ok(
        overlapRatio >= 4.5,
        scheme.id + " " + modes[m] + " overlap chip " + overlapRatio.toFixed(2)
      );
      const pageRatio = contrastRatio(tokens.text, tokens.dark);
      assert.ok(
        pageRatio >= 4.5,
        scheme.id + " " + modes[m] + " customer link on page " + pageRatio.toFixed(2)
      );
      const cardRatio = contrastRatio(tokens.text, tokens.card);
      assert.ok(
        cardRatio >= 4.5,
        scheme.id + " " + modes[m] + " customer link on card " + cardRatio.toFixed(2)
      );
    }
  }
  assert.match(jobHeader, /text-m-text underline/);
  assert.equal(jobHeader.indexOf("text-m-accent"), -1);
});

test("white initials on hsl(h 50% 28%) are ≥4.5 for every hue", function () {
  for (let h = 0; h < 360; h++) {
    const bg = hslToHex(h, TECH_AVATAR_SATURATION, TECH_AVATAR_LIGHTNESS);
    const ratio = contrastRatio("#ffffff", bg);
    assert.ok(ratio >= 4.5, "hue " + h + " " + ratio.toFixed(2) + " " + bg);
  }
});
