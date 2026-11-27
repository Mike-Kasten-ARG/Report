import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { contrastRatio } from "../../../lib/theme/appearance";
import { JOB_STATUSES } from "../../../lib/service/types";
import { mixHex, statusHex, SVC_DARK, SVC_LIGHT, SVC_STATUS_TONES } from "./statusColors";

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "serviceJobs.css"), "utf8");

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

test("WCAG 4.5:1 for status colors on 10% tint", function () {
  for (let i = 0; i < JOB_STATUSES.length; i++) {
    const status = JOB_STATUSES[i];
    const darkHex = statusHex(status, "dark");
    const lightHex = statusHex(status, "light");
    const darkBg = mixHex(darkHex, "#121a28", 0.1);
    const lightBg = mixHex(lightHex, "#ffffff", 0.1);
    assert.ok(contrastRatio(darkHex, darkBg) >= 4.5, status + " dark " + contrastRatio(darkHex, darkBg).toFixed(2));
    assert.ok(contrastRatio(lightHex, lightBg) >= 4.5, status + " light " + contrastRatio(lightHex, lightBg).toFixed(2));
  }
  assert.ok(contrastRatio(SVC_DARK.warn, mixHex(SVC_DARK.warn, "#121a28", 0.1)) >= 4.5);
  assert.ok(contrastRatio(SVC_LIGHT.warn, mixHex(SVC_LIGHT.warn, "#ffffff", 0.1)) >= 4.5);
  assert.equal(SVC_STATUS_TONES.scheduled, "scheduled");
});
