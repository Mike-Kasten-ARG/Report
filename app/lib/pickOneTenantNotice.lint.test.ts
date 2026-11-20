import assert from "node:assert/strict";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { PickOneOrFallback } from "../components/PickOneTenantNotice";
import CardError from "../components/chrome/CardError";
import { BuilderError } from "../components/builder/chrome";
import { Mikes360Error, Mikes360Retry } from "../components/mikes360/shell";
import CrmUiError from "../components/crm/CrmUiError";
import AskMikeAdminErrorState from "../components/admin/AskMikeAdminErrorState";
import { UiError } from "../components/UiStates";
import { PUBLIC_UI_ERROR_MESSAGE } from "./http/publicErrorMessage";
import { SALESMAN_NEED_CODES } from "./auth/salesmanFilter";
import { FORBIDDEN_TENANT, PICK_ONE_COMPANY, PICK_ONE_TENANT, tenantContextReady } from "./tenantScopeConstants";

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
  { file: "app/what-if/WhatIfPromptPage.tsx", marker: "what-if-form-error" },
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

function jsxBraceExpr(src: string, from: number) {
  const start = src.indexOf("{", from);
  if (start < 0) return "";
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const ch = src.charCodeAt(i);
    if (ch === 123) depth += 1;
    else if (ch === 125) {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return src.slice(start);
}

test("PickOneOrFallback fallbacks must not interpolate a raw error variable", function () {
  const files: string[] = [];
  walk(join(ROOT, "app"), files);
  const offenders: string[] = [];
  const openRe = /<PickOneOrFallback\b/g;
  const rawVar = /\{(?:error|message|err)(?:\s|\||\}|\?)/;
  for (let i = 0; i < files.length; i++) {
    const rel = relPath(files[i]);
    if (rel.endsWith(".test.ts") || rel.endsWith(".test.tsx")) continue;
    const src = readFileSync(files[i], "utf8");
    openRe.lastIndex = 0;
    let m;
    while ((m = openRe.exec(src))) {
      const fbAt = src.indexOf("fallback=", m.index);
      if (fbAt < 0 || fbAt > m.index + 1600) continue;
      const expr = jsxBraceExpr(src, fbAt);
      if (rawVar.test(expr)) offenders.push(rel + ":" + lineAt(src, m.index));
    }
  }
  assert.deepEqual(
    offenders,
    [],
    "PickOneOrFallback fallback must not render {error} / {message}:\n" + offenders.join("\n")
  );
});

test("shared page error helpers map Pick one tenant to the friendly notice", function () {
  const ui = readFileSync(join(ROOT, "app/components/UiStates.tsx"), "utf8");
  const notice = readFileSync(join(ROOT, "app/components/PickOneTenantNotice.tsx"), "utf8");
  const card = readFileSync(join(ROOT, "app/components/chrome/CardError.tsx"), "utf8");
  const builder = readFileSync(join(ROOT, "app/components/builder/chrome.tsx"), "utf8");
  const mikes = readFileSync(join(ROOT, "app/components/mikes360/shell.tsx"), "utf8");
  const crm = readFileSync(join(ROOT, "app/components/crm/CrmUiError.tsx"), "utf8");
  const admin = readFileSync(join(ROOT, "app/components/admin/AskMikeAdminErrorState.tsx"), "utf8");
  const constants = readFileSync(join(ROOT, "app/lib/tenantScopeConstants.ts"), "utf8");
  assert.match(notice, /PickOneOrFallback/);
  assert.match(notice, /isPickOneTenantError/);
  assert.match(ui, /PickOneOrFallback/);
  assert.match(ui, /PUBLIC_UI_ERROR_MESSAGE/);
  assert.doesNotMatch(ui, /isPickOneTenantError\(error\)[\s\S]{0,80}API Error/);
  assert.doesNotMatch(ui, /text-commentary">\{error\}/);
  assert.match(card, /isPickOneTenantError/);
  assert.match(card, /PickOneTenantNotice/);
  assert.match(card, /PUBLIC_UI_ERROR_MESSAGE/);
  assert.doesNotMatch(card, /not available here yet/);
  assert.doesNotMatch(card, /text-commentary">\{error\}/);
  assert.match(builder, /isPickOneTenantError/);
  assert.match(builder, /PickOneTenantNotice/);
  assert.match(builder, /PUBLIC_UI_ERROR_MESSAGE/);
  assert.doesNotMatch(builder, /<p>\{message\}<\/p>/);
  assert.match(mikes, /isPickOneTenantError/);
  assert.match(mikes, /PUBLIC_UI_ERROR_MESSAGE/);
  assert.match(crm, /isPickOneTenantError/);
  assert.match(crm, /CrmPickOneCompany/);
  assert.match(admin, /isPickOneTenantError/);
  assert.match(admin, /PickOneTenantNotice/);
  assert.match(admin, /adminUiErrorText/);
  assert.doesNotMatch(admin, /text-commentary">\{error\}/);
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
  const SQL_LEAK = "relation public.nte_invoice_h does not exist LEAK-SQL-STACK";
  const PARSE_LEAK = "Unexpected token 'R', \"RAW_DB_ERR\" is not valid JSON";

  const pick = renderToStaticMarkup(createElement(UiError, { error: PICK_ONE_TENANT }));
  assert.match(pick, /data-testid="pick-one-tenant"/);
  assert.doesNotMatch(pick, /API Error/);
  assert.doesNotMatch(pick, /Something went wrong/);

  const server = renderToStaticMarkup(createElement(UiError, { error: "Internal Server Error" }));
  assert.match(server, /Couldn(?:'|&#39;|&apos;|&#x27;)t load/);
  assert.doesNotMatch(server, /API Error/);
  assert.match(server, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(server, /Internal Server Error/);
  assert.doesNotMatch(server, /data-testid="pick-one-tenant"/);

  const sql = renderToStaticMarkup(createElement(UiError, { error: SQL_LEAK }));
  assert.match(sql, /Couldn(?:'|&#39;|&apos;|&#x27;)t load/);
  assert.doesNotMatch(sql, /API Error/);
  assert.match(sql, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(sql, /nte_invoice_h/);
  assert.doesNotMatch(sql, /LEAK-SQL-STACK/);

  const parse = renderToStaticMarkup(createElement(UiError, { error: PARSE_LEAK }));
  assert.match(parse, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(parse, /RAW_DB_ERR/);
  assert.doesNotMatch(parse, /Unexpected token/);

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

  const cardLeak = renderToStaticMarkup(createElement(CardError, { error: SQL_LEAK }));
  assert.match(cardLeak, /This card could not load/);
  assert.match(cardLeak, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(cardLeak, /nte_invoice_h/);
  assert.doesNotMatch(cardLeak, /data-testid="pick-one-tenant"/);

  const builderPick = renderToStaticMarkup(createElement(BuilderError, { message: PICK_ONE_TENANT }));
  assert.match(builderPick, /data-testid="pick-one-tenant"/);
  const builderLeak = renderToStaticMarkup(createElement(BuilderError, { message: SQL_LEAK }));
  assert.match(builderLeak, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(builderLeak, /nte_invoice_h/);
  assert.doesNotMatch(builderLeak, /data-testid="pick-one-tenant"/);

  const retryPick = renderToStaticMarkup(
    createElement(Mikes360Retry, { error: PICK_ONE_TENANT, onRetry: function () {} })
  );
  assert.match(retryPick, /data-testid="mikes360-pick-one-tenant"/);
  const retryLeak = renderToStaticMarkup(
    createElement(Mikes360Retry, { error: PARSE_LEAK, onRetry: function () {} })
  );
  assert.match(retryLeak, /mikes360-retry/);
  assert.match(retryLeak, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(retryLeak, /RAW_DB_ERR/);
  assert.doesNotMatch(retryLeak, /Unexpected token/);

  const mikesLeak = renderToStaticMarkup(createElement(Mikes360Error, { title: "Customer 360", error: SQL_LEAK }));
  assert.match(mikesLeak, /Couldn(?:'|&#39;|&apos;|&#x27;)t load/);
  assert.doesNotMatch(mikesLeak, /API Error/);
  assert.doesNotMatch(mikesLeak, /nte_invoice_h/);

  const crmPick = renderToStaticMarkup(createElement(CrmUiError, { error: PICK_ONE_COMPANY }));
  assert.match(crmPick, /data-testid="pick-one-company"/);
  const crmLeak = renderToStaticMarkup(createElement(CrmUiError, { error: SQL_LEAK }));
  assert.match(crmLeak, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(crmLeak, /nte_invoice_h/);
  assert.doesNotMatch(crmLeak, /data-testid="pick-one-company"/);

  const adminPick = renderToStaticMarkup(createElement(AskMikeAdminErrorState, { error: PICK_ONE_TENANT }));
  assert.match(adminPick, /data-testid="pick-one-tenant"/);
  assert.doesNotMatch(adminPick, /This page could not load/);

  const adminAuth = renderToStaticMarkup(createElement(AskMikeAdminErrorState, { error: FORBIDDEN_TENANT }));
  assert.match(adminAuth, new RegExp(FORBIDDEN_TENANT));
  assert.doesNotMatch(adminAuth, /data-testid="pick-one-tenant"/);

  const adminForm = renderToStaticMarkup(
    createElement(AskMikeAdminErrorState, { error: "Couldn't save: invalid email" })
  );
  assert.match(adminForm, /invalid email/);
  assert.doesNotMatch(adminForm, /data-testid="pick-one-tenant"/);

  const adminLeak = renderToStaticMarkup(createElement(AskMikeAdminErrorState, { error: SQL_LEAK }));
  assert.match(adminLeak, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.doesNotMatch(adminLeak, /nte_invoice_h/);
  assert.doesNotMatch(adminLeak, /LEAK-SQL-STACK/);

  const adminSalesman = renderToStaticMarkup(createElement(AskMikeAdminErrorState, { error: SALESMAN_NEED_CODES }));
  assert.match(adminSalesman, /Couldn(?:'|&#39;|&apos;|&#x27;)t save/);
  assert.doesNotMatch(adminSalesman, /This page could not load/);
  assert.match(adminSalesman, /salesperson code/);

  const adminUnknownCode = renderToStaticMarkup(
    createElement(AskMikeAdminErrorState, {
      error: "Salesman code 99 is not a salesperson code on this company's books.",
    })
  );
  assert.match(adminUnknownCode, /Couldn(?:'|&#39;|&apos;|&#x27;)t save/);
  assert.doesNotMatch(adminUnknownCode, /This page could not load/);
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
