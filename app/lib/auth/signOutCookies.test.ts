import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_COOKIE } from "../demo/persist";
import {
  AUTHJS_COOKIE_BASES,
  authCookieNamesToClear,
  cookieHostsFor,
  expireSignedOutMarkerInStore,
  formatSetCookie,
  jwtMayWriteDemoCookie,
  loginGateRedirect,
  SIGN_OUT_PATH,
  SIGN_OUT_REDIRECT,
  SIGNED_OUT_COOKIE,
  SIGNED_OUT_MAX_AGE,
  sessionExpireCookieSpecs,
  signOutCookieSpecs,
  signedOutMarkerClearSpecs,
  signedOutMarkerSetSpecs,
  successfulLoginSetCookieHeaders,
} from "./signOutCookies";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function headerHas(lines: string[], pattern: RegExp) {
  for (let i = 0; i < lines.length; i++) {
    if (pattern.test(lines[i])) return true;
  }
  return false;
}

function collectSetCookies(store: { lines: string[] }): {
  set: (
    name: string,
    value: string,
    options: {
      path?: string;
      maxAge?: number;
      sameSite?: string;
      secure?: boolean;
      httpOnly?: boolean;
      domain?: string;
      expires?: Date;
    }
  ) => void;
  lines: string[];
} {
  const lines: string[] = [];
  return {
    lines: lines,
    set: function (name, value, options) {
      const spec = {
        name: name,
        value: value,
        path: options.path || "/",
        maxAge: options.maxAge == null ? 0 : options.maxAge,
        sameSite: "Lax" as const,
        secure: options.secure,
        httpOnly: options.httpOnly,
        domain: options.domain,
      };
      lines.push(formatSetCookie(spec));
    },
  };
}

test("sign-out expires every cookie login and Demo Mode set, with matching Path/SameSite/Secure", function () {
  const names = authCookieNamesToClear();
  assert.ok(names.indexOf("authjs.session-token") >= 0);
  assert.ok(names.indexOf("__Secure-authjs.session-token") >= 0);
  assert.ok(names.indexOf("__Secure-authjs.session-token.1") >= 0);
  assert.ok(names.indexOf("__Host-authjs.csrf-token") >= 0);
  assert.ok(names.indexOf("authjs.callback-url") >= 0);
  assert.ok(names.indexOf(DEMO_COOKIE) >= 0);
  for (let i = 0; i < AUTHJS_COOKIE_BASES.length; i++) {
    assert.ok(names.indexOf(AUTHJS_COOKIE_BASES[i]) >= 0, AUTHJS_COOKIE_BASES[i]);
  }

  const specs = sessionExpireCookieSpecs("www.askmike.tools");
  function find(name: string, opts: { secure?: boolean; httpOnly?: boolean; domain?: string }) {
    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      if (spec.name !== name) continue;
      if ("secure" in opts && !!spec.secure !== !!opts.secure) continue;
      if ("httpOnly" in opts && !!spec.httpOnly !== !!opts.httpOnly) continue;
      if ("domain" in opts && spec.domain !== opts.domain) continue;
      return spec;
    }
    return null;
  }

  const sessionSecure = find("__Secure-authjs.session-token", { secure: true, httpOnly: true });
  assert.ok(sessionSecure);
  assert.equal(sessionSecure.path, "/");
  assert.equal(sessionSecure.maxAge, 0);
  assert.equal(sessionSecure.sameSite, "Lax");
  assert.match(formatSetCookie(sessionSecure), /Secure/);
  assert.match(formatSetCookie(sessionSecure), /HttpOnly/);

  const sessionDev = find("authjs.session-token", { httpOnly: true, secure: false });
  assert.ok(sessionDev);
  assert.equal(sessionDev.maxAge, 0);
  assert.equal(!!sessionDev.secure, false);

  const demo = find(DEMO_COOKIE, { secure: false, httpOnly: false });
  assert.ok(demo);
  assert.equal(demo.path, "/");
  assert.equal(demo.maxAge, 0);
  assert.doesNotMatch(formatSetCookie(demo), /HttpOnly/);
});

test("(iii) logout response expires every session cookie variant and sets a host-only short marker", function () {
  const hosts = cookieHostsFor("www.askmike.tools");
  assert.ok(hosts.indexOf(undefined) >= 0);
  assert.ok(hosts.indexOf("www.askmike.tools") >= 0);
  assert.ok(hosts.indexOf("askmike.tools") >= 0);
  assert.ok(hosts.indexOf(".askmike.tools") >= 0);

  const specs = signOutCookieSpecs({ host: "www.askmike.tools", setMarker: true });
  const joined = specs.map(formatSetCookie).join("\n");
  assert.match(joined, /__Secure-authjs\.session-token=; Path=\/; Max-Age=0/);
  assert.match(joined, /authjs\.session-token=; Path=\/; Max-Age=0/);
  assert.match(joined, /mcubed-demo-mode=; Path=\/; Max-Age=0/);
  assert.match(joined, /Domain=askmike\.tools/);
  assert.match(joined, /Domain=www\.askmike\.tools/);
  assert.match(joined, /Domain=\.askmike\.tools/);

  const markers = specs.filter(function (spec) {
    return spec.name === SIGNED_OUT_COOKIE && spec.value === "1";
  });
  assert.ok(markers.length >= 1);
  for (let i = 0; i < markers.length; i++) {
    assert.equal(markers[i].domain, undefined, "marker must be host-only");
    assert.ok(markers[i].maxAge >= 60 && markers[i].maxAge <= 300);
  }
  assert.ok(SIGNED_OUT_MAX_AGE >= 60 && SIGNED_OUT_MAX_AGE <= 300);

  const logout = read("app/api/auth/logout/route.ts");
  assert.match(logout, /applySignOutCookiesToHeaders/);
  assert.match(logout, /setMarker:\s*true/);
  assert.match(logout, /303/);
  assert.equal(SIGN_OUT_PATH, "/api/auth/logout");
  assert.equal(SIGN_OUT_REDIRECT, "/login");
});

test("(i) Domain=askmike.tools marker is expired on login/continue and continue is not sent back to /login", function () {
  const host = "askmike.tools";
  const specs = signedOutMarkerClearSpecs(host);
  const domains: (string | undefined)[] = [];
  for (let i = 0; i < specs.length; i++) {
    assert.equal(specs[i].name, SIGNED_OUT_COOKIE);
    assert.equal(specs[i].value, "");
    assert.equal(specs[i].maxAge, 0);
    assert.equal(specs[i].path, "/");
    if (domains.indexOf(specs[i].domain) < 0) domains.push(specs[i].domain);
  }
  assert.ok(domains.indexOf(undefined) >= 0, "host-only expire");
  assert.ok(domains.indexOf("askmike.tools") >= 0, "Domain=askmike.tools expire");
  assert.ok(domains.indexOf(".askmike.tools") >= 0, "Domain=.askmike.tools expire");
  assert.ok(domains.indexOf("www.askmike.tools") >= 0, "Domain=www.askmike.tools expire");

  const lines = successfulLoginSetCookieHeaders(host);
  assert.ok(headerHas(lines, /askmike-signed-out=; Path=\/; Max-Age=0/));
  assert.ok(headerHas(lines, /Domain=askmike\.tools/));
  assert.ok(headerHas(lines, /Domain=\.askmike\.tools/));
  assert.ok(headerHas(lines, /Domain=www\.askmike\.tools/));
  assert.equal(
    headerHas(lines, /askmike-signed-out=1/),
    false,
    "login must expire the marker, not re-set it"
  );

  const store = collectSetCookies({ lines: [] });
  expireSignedOutMarkerInStore(store, host);
  const stored = store.lines.join("\n");
  assert.match(stored, /askmike-signed-out=; Path=\/; Max-Age=0/);
  assert.match(stored, /Domain=askmike\.tools/);
  assert.match(stored, /Domain=\.askmike\.tools/);
  assert.match(stored, /Domain=www\.askmike\.tools/);
  assert.doesNotMatch(stored, /askmike-signed-out=1/);

  // d5f0df7 loginAction called signedOutMarkerClearSpecs() with no host, which
  // only expired the host-only copy. Domain=askmike.tools leftovers survived.
  const noHost = signedOutMarkerClearSpecs();
  const noHostDomains = noHost.map(function (spec) {
    return spec.domain;
  });
  assert.ok(
    noHostDomains.indexOf("askmike.tools") >= 0,
    "even a missing Host still expires Domain=askmike.tools leftovers"
  );

  assert.equal(
    loginGateRedirect({
      path: "/login/continue",
      method: "GET",
      loggedIn: true,
      tenantId: "yb",
      signedOut: true,
    }),
    null,
    "valid session + leftover marker must not redirect continue → /login"
  );
  assert.equal(
    loginGateRedirect({
      path: "/login",
      method: "POST",
      loggedIn: false,
      signedOut: true,
    }),
    null,
    "POST /login must ignore the marker"
  );

  const loginAction = read("app/login/actions.ts");
  assert.match(loginAction, /headers\(\)\.get\(\s*["']host["']\s*\)/);
  assert.match(loginAction, /expireSignedOutMarkerInStore\(\s*cookies\(\),\s*host\s*\)/);
  assert.doesNotMatch(loginAction, /signedOutMarkerClearSpecs\(\s*\)/);
  assert.doesNotMatch(loginAction, /restoreSignedOutMarker/);
  assert.doesNotMatch(loginAction, /SIGNED_OUT_COOKIE,\s*"1"/);

  const continuePage = read("app/login/continue/page.tsx");
  assert.match(continuePage, /expireSignedOutMarkerInStore\(\s*cookies\(\),\s*host\s*\)/);
  assert.match(continuePage, /headers\(\)\.get\(\s*["']host["']\s*\)/);
});

test("(ii) middleware with a stale marker plus a valid session lets /login/continue and / through", function () {
  assert.equal(
    loginGateRedirect({
      path: "/login/continue",
      method: "GET",
      loggedIn: true,
      tenantId: "yb",
      signedOut: true,
    }),
    null,
    "stale marker must not bounce a valid session off /login/continue"
  );
  assert.equal(
    loginGateRedirect({
      path: "/login",
      method: "GET",
      loggedIn: true,
      tenantId: "yb",
      signedOut: true,
    }),
    null,
    "GET /login with a marker stays on the form (does not bounce to /)"
  );
  assert.equal(
    loginGateRedirect({
      path: "/login",
      method: "GET",
      loggedIn: true,
      tenantId: "yb",
      signedOut: false,
    }),
    "/"
  );

  const mw = read("middleware.ts");
  assert.doesNotMatch(mw, /function signedOutResponse/);
  assert.doesNotMatch(mw, /setMarker:\s*true/);
  assert.doesNotMatch(mw, /return signedOutResponse\(req\)/);
  assert.doesNotMatch(mw, /if \(hasSignedOutMarker[\s\S]{0,200}return signedOutResponse/);
  assert.match(mw, /loginGateRedirect/);
  assert.match(mw, /method:\s*req\.method/);
  assert.match(mw, /authMiddleware\(req,\s*event\)/);
  assert.match(mw, /applySignedOutMarkerExpireToHeaders/);
});

test("(iv) nothing other than logout sets the signed-out marker", function () {
  const setMarker = /setMarker:\s*true/;
  assert.match(read("app/api/auth/logout/route.ts"), setMarker);

  const others = [
    "middleware.ts",
    "app/api/auth/[...nextauth]/route.ts",
    "app/login/actions.ts",
    "auth.ts",
    "app/login/continue/page.tsx",
    "app/lib/format/useDashCacheSession.ts",
  ];
  for (let i = 0; i < others.length; i++) {
    const src = read(others[i]);
    assert.doesNotMatch(src, setMarker, others[i] + " must not set the marker");
  }

  const sets = signedOutMarkerSetSpecs();
  for (let i = 0; i < sets.length; i++) {
    assert.equal(sets[i].domain, undefined);
    assert.equal(sets[i].value, "1");
    assert.ok(sets[i].maxAge >= 60 && sets[i].maxAge <= 300);
  }
});

test("jwt demo cookie writes only on login/update with a valid token", function () {
  assert.equal(jwtMayWriteDemoCookie({ hasUser: true, userId: "u1", username: "Demo" }), true);
  assert.equal(jwtMayWriteDemoCookie({ hasUser: false, trigger: "update", userId: "u1" }), true);
  assert.equal(jwtMayWriteDemoCookie({ hasUser: false, trigger: undefined, userId: "u1", username: "Demo" }), false);
  assert.equal(jwtMayWriteDemoCookie({ hasUser: false, userId: "", username: "" }), false);

  const auth = read("auth.ts");
  assert.match(auth, /jwtMayWriteDemoCookie/);
  assert.match(auth, /expireSignedOutMarkerInStore\(\s*cookies\(\),\s*requestHost\(\)\s*\)/);

  const client = read("app/lib/format/useDashCacheSession.ts");
  assert.match(client, /window\.location\.replace\(SIGN_OUT_PATH\)/);
  assert.doesNotMatch(client, /signOut\s*\(/);

  const handlers = read("app/api/auth/[...nextauth]/route.ts");
  assert.doesNotMatch(handlers, /setMarker:\s*true/);
  assert.doesNotMatch(handlers, /authSessionShouldReturnEmpty/);

  const loginPage = read("app/login/page.tsx");
  assert.doesNotMatch(loginPage, /searchParams/);
  assert.doesNotMatch(loginPage, /useEffect/);
  assert.match(loginPage, /loginAction/);
});
