import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { PickOneOrFallback } from "../components/PickOneTenantNotice";
import CardError from "../components/chrome/CardError";
import { UiError } from "../components/UiStates";
import { PICK_ONE_TENANT, tenantContextReady } from "./tenantScopeConstants";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".next"]);
const RAW_BOX_OWNERS = [
  "app/components/UiStates.tsx",
];
/**
 * Out-of-lane or not B4:
 * - open-order-dash / api/open-orders / api/quotes — Coder 4 (#419)
 * - tenant-scope.ts — frozen until #418
 * - app/lib/help/ — help copy, not page error UI
 * - CRM / login / master-settings — B3 or auth/settings, not combined dashboards
 */
const EXCLUDED_PREFIXES = [
  "app/open-order-dash/",
  "app/api/open-orders",
  "app/api/quotes",
  "app/lib/tenant-scope.ts",
  "app/lib/help/",
  "app/crm/",
  "app/components/crm/",
  "app/login/",
  "app/master-settings/",
];
const FORM_ERROR_EXEMPT = [
  { file: "app/what-if/page.tsx", marker: "what-if-form-error" },
];

const RAW_BOX_RES = [
  /bg-red-900\/20[\s\S]{0,240}\{[^}]*error[^}]*\}/g,
  /text-red-300[\s\S]{0,160}\{(?:error|resolved\.error)(?:\s|\||\}|\?)/g,
  /font-medium["']?[^>]*>API Error</g,
  />API Error<\/p>/g,
];
const SITE_LOOKBACK = 400;
const HANDLER_RE =
  /\b(?:PickOneOrFallback|PickOneTenantNotice|isPickOneTenantError|UiError|CardError|BuilderError|Mikes360Error|Mikes360PickOneTenant)\b/;

function walk(dir: string, out: string[]) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (let i = 0; i < entries.length; i++) {
    if (SKIP_DIRS.has(entries[i])) continue;
    const full = join(dir, entries[i]);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (st.isFile() && /\.(ts|tsx|js|mjs)$/.test(entries[i])) {
      out.push(full);
    }
  }
  return out;
}

function relPath(full: string) {
  return relative(ROOT, full).split("\\").join("/");
}

function excluded(rel: string) {
  for (let i = 0; i < EXCLUDED_PREFIXES.length; i++) {
    if (rel.indexOf(EXCLUDED_PREFIXES[i]) === 0) return true;
  }
  return false;
}

function stripComments(src: string) {
  return src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function lineAt(src: string, index: number) {
  let line = 1;
  for (let i = 0; i < index && i < src.length; i++) {
    if (src.charCodeAt(i) === 10) line++;
  }
  return line;
}

function findRawBoxSites(src: string) {
  const sites: { index: number; line: number }[] = [];
  const seen = new Set<number>();
  for (let r = 0; r < RAW_BOX_RES.length; r++) {
    const re = new RegExp(RAW_BOX_RES[r].source, "g");
    let m;
    while ((m = re.exec(src))) {
      const index = m.index;
      if (seen.has(index)) continue;
      seen.add(index);
      sites.push({ index: index, line: lineAt(src, index) });
    }
  }
  return sites;
}

function siteHandled(src: string, index: number) {
  const before = src.slice(Math.max(0, index - SITE_LOOKBACK), index);
  return HANDLER_RE.test(before);
}

function siteExemptFormError(rel: string, src: string, index: number) {
  for (let i = 0; i < FORM_ERROR_EXEMPT.length; i++) {
    if (FORM_ERROR_EXEMPT[i].file !== rel) continue;
    const around = src.slice(Math.max(0, index - SITE_LOOKBACK), Math.min(src.length, index + 80));
    if (around.indexOf(FORM_ERROR_EXEMPT[i].marker) >= 0) return true;
  }
  return false;
}

test("shared page error helpers map Pick one tenant to the friendly notice", function () {
  const ui = readFileSync(join(ROOT, "app/components/UiStates.tsx"), "utf8");
  const notice = readFileSync(join(ROOT, "app/components/PickOneTenantNotice.tsx"), "utf8");
  const card = readFileSync(join(ROOT, "app/components/chrome/CardError.tsx"), "utf8");
  const builder = readFileSync(join(ROOT, "app/components/builder/chrome.tsx"), "utf8");
  const constants = readFileSync(join(ROOT, "app/lib/tenantScopeConstants.ts"), "utf8");
  assert.match(notice, /PickOneOrFallback/);
  assert.match(notice, /isPickOneTenantError/);
  assert.match(ui, /PickOneOrFallback/);
  assert.doesNotMatch(ui, /isPickOneTenantError\(error\)[\s\S]{0,80}API Error/);
  assert.match(card, /isPickOneTenantError/);
  assert.match(card, /PickOneTenantNotice/);
  assert.doesNotMatch(card, /not available here yet/);
  assert.match(builder, /isPickOneTenantError/);
  assert.match(builder, /PickOneTenantNotice/);
  assert.match(constants, /PICK_ONE_TENANT_CODE/);
  assert.match(constants, /pickOneTenantResponseBody/);
});

test("each raw error box is wrapped or guarded for Pick one tenant", function () {
  const files: string[] = [];
  walk(join(ROOT, "app"), files);
  const offenders: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const rel = relPath(files[i]);
    if (excluded(rel)) continue;
    if (rel.endsWith(".test.ts") || rel.endsWith(".test.tsx")) continue;
    if (RAW_BOX_OWNERS.indexOf(rel) >= 0) continue;
    const src = readFileSync(files[i], "utf8");
    const sites = findRawBoxSites(src);
    for (let s = 0; s < sites.length; s++) {
      if (!siteHandled(src, sites[s].index) && !siteExemptFormError(rel, src, sites[s].index)) {
        offenders.push(rel + ":" + sites[s].line);
      }
    }
  }
  assert.deepEqual(
    offenders,
    [],
    "each raw error box must sit behind UiError / PickOneOrFallback / isPickOneTenantError:\n" +
      offenders.join("\n")
  );
});

test("tenant context is unresolved while the session is still loading", function () {
  assert.equal(tenantContextReady("loading", ""), false);
  assert.equal(tenantContextReady("loading", "st_cpg"), true);
  assert.equal(tenantContextReady("authenticated", ""), true);
  assert.equal(tenantContextReady("authenticated", "st_cpg"), true);
});

test("UiError and PickOneOrFallback render the notice only for Pick one tenant", function () {
  const pick = renderToStaticMarkup(createElement(UiError, { error: PICK_ONE_TENANT }));
  assert.match(pick, /data-testid="pick-one-tenant"/);
  assert.doesNotMatch(pick, /API Error/);

  const server = renderToStaticMarkup(createElement(UiError, { error: "Internal Server Error" }));
  assert.match(server, /API Error/);
  assert.doesNotMatch(server, /data-testid="pick-one-tenant"/);

  const empty = renderToStaticMarkup(
    createElement(PickOneOrFallback, {
      error: "",
      fallback: createElement("div", { className: "ui-error" }, "fallback-empty"),
    })
  );
  assert.match(empty, /fallback-empty/);
  assert.doesNotMatch(empty, /data-testid="pick-one-tenant"/);

  const missing = renderToStaticMarkup(
    createElement(PickOneOrFallback, {
      error: null,
      fallback: createElement("div", { className: "ui-error" }, "fallback-null"),
    })
  );
  assert.match(missing, /fallback-null/);
  assert.doesNotMatch(missing, /data-testid="pick-one-tenant"/);

  const cardPick = renderToStaticMarkup(createElement(CardError, { error: PICK_ONE_TENANT }));
  assert.match(cardPick, /data-testid="pick-one-tenant"/);
  assert.match(cardPick, /Choose one company in the sidebar tenant picker/);
  assert.doesNotMatch(cardPick, /not available here yet/);
  assert.doesNotMatch(cardPick, /This card could not load/);
});

test("APIs that say Pick one tenant must use the standard PICK_ONE_TENANT code", function () {
  const files: string[] = [];
  walk(join(ROOT, "app"), files);
  const offenders: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const rel = relPath(files[i]);
    if (excluded(rel)) continue;
    if (rel.endsWith(".test.ts") || rel.endsWith(".test.tsx")) continue;
    if (rel === "app/lib/tenantScopeConstants.ts") continue;
    const src = stripComments(readFileSync(files[i], "utf8"));
    const hasLiteral = /["']Pick one tenant["']/.test(src);
    if (!hasLiteral) continue;
    const usesCode = /\bPICK_ONE_TENANT\b/.test(src) || /\bPICK_ONE_TENANT_CODE\b/.test(src);
    if (!usesCode) offenders.push(rel);
  }
  assert.deepEqual(
    offenders,
    [],
    "Pick one tenant message must use PICK_ONE_TENANT / PICK_ONE_TENANT_CODE:\n" + offenders.join("\n")
  );
});
