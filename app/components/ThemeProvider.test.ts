import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

mock.module("next/navigation", {
  namedExports: {
    usePathname: function () {
      return "/login";
    },
  },
});

mock.module("next-auth/react", {
  namedExports: {
    useSession: function () {
      return undefined;
    },
  },
});

test("sessionFromUseSession is null-safe when useSession returns undefined", async function () {
  const { sessionFromUseSession } = await import("./ThemeProvider.tsx");
  const empty = sessionFromUseSession(undefined);
  assert.equal(empty.session, null);
  assert.equal(empty.status, "unauthenticated");
  assert.equal(sessionFromUseSession(null).session, null);
  assert.equal(sessionFromUseSession(null).status, "unauthenticated");
  const authed = sessionFromUseSession({
    data: { user: { tenantId: "yb" } },
    status: "authenticated",
  });
  assert.equal(authed.status, "authenticated");
  assert.equal(authed.session && authed.session.user && authed.session.user.tenantId, "yb");
});

test("ThemeProvider renders at /login when useSession() is undefined", async function () {
  const { ThemeProvider } = await import("./ThemeProvider.tsx");
  const html = renderToStaticMarkup(createElement(ThemeProvider, null, "login-ok"));
  assert.match(html, /login-ok/);
  const src = readFileSync(join(process.cwd(), "app/components/ThemeProvider.tsx"), "utf8");
  assert.match(src, /sess\?\.data \?\? null/);
  assert.match(src, /sess\?\.status \?\? "unauthenticated"/);
});

test("theme fetch applies color scheme without the first-render dark appearance", function () {
  const src = readFileSync(join(process.cwd(), "app/components/ThemeProvider.tsx"), "utf8");
  const start = src.indexOf('fetch("/api/settings/theme")');
  const end = src.indexOf("const setTheme");
  assert.ok(start >= 0 && end > start, "fetch effect is present");
  const fetchBlock = src.slice(start, end);
  assert.match(fetchBlock, /applyThemeToDocument\(next\)/);
  assert.doesNotMatch(fetchBlock, /applyThemeToDocument\(next,\s*appearance\)/);
});

test("setTheme returns the shell to dark appearance", function () {
  const src = readFileSync(join(process.cwd(), "app/components/ThemeProvider.tsx"), "utf8");
  const start = src.indexOf("const setTheme = useCallback");
  const end = src.indexOf("const setAppearance = useCallback");
  assert.ok(start >= 0 && end > start, "setTheme is present");
  const block = src.slice(start, end);
  assert.match(block, /setAppearanceState\("dark"\)/);
  assert.match(block, /persistAppearance\("dark"\)/);
  assert.match(block, /applyThemeToDocument\(next,\s*"dark"\)/);
  assert.match(block, /persistThemeLocally\(next\)/);
  assert.match(block, /JSON\.stringify\(\{ themeId: next \}\)/);
});
