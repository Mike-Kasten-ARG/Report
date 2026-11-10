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
    useRouter: function () {
      return { replace: function () {}, push: function () {}, prefetch: function () {} };
    },
    useSearchParams: function () {
      return new URLSearchParams();
    },
  },
});

test("SessionProvider session={null} skips GET /api/auth/session on mount in beta.25", function () {
  const reactSrc = readFileSync(join(process.cwd(), "node_modules/next-auth/react.js"), "utf8");
  assert.match(reactSrc, /const hasInitialSession = props\.session !== undefined/);
  assert.match(reactSrc, /storageEvent \|\| __NEXTAUTH\._session === undefined/);
  assert.match(reactSrc, /__NEXTAUTH\._session === null/);

  function wouldFetchOnMount(sessionProp: unknown) {
    const hasInitialSession = sessionProp !== undefined;
    const stored = hasInitialSession ? sessionProp : undefined;
    const storageEvent = false;
    const event = undefined;
    if (storageEvent || stored === undefined) return true;
    if (!event || stored === null) return false;
    return true;
  }
  assert.equal(wouldFetchOnMount(null), false);
  assert.equal(wouldFetchOnMount(undefined), true);
});

test("AppShell at /login keeps SessionProvider and ThemeProvider without crashing", async function () {
  const { default: AppShell, LOGIN_FORM_SESSION_PROVIDER_PROPS } = await import("./AppShell.tsx");
  assert.equal(LOGIN_FORM_SESSION_PROVIDER_PROPS.session, null);
  assert.equal(LOGIN_FORM_SESSION_PROVIDER_PROPS.refetchOnWindowFocus, false);
  assert.equal(LOGIN_FORM_SESSION_PROVIDER_PROPS.refetchInterval, 0);
  const html = renderToStaticMarkup(
    createElement(AppShell, { initialDemoMode: false }, "login-shell")
  );
  assert.match(html, /login-shell/);
  const src = readFileSync(join(process.cwd(), "app/components/AppShell.tsx"), "utf8");
  assert.match(src, /LOGIN_FORM_SESSION_PROVIDER_PROPS/);
  assert.match(src, /sessionProviderMountKey\(pathname\)/);
  assert.match(src, /key=\{mountKey\}/);
  assert.doesNotMatch(src, /skipSessionProvider/);
});
