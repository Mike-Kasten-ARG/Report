import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_COOKIE } from "../demo/persist";
import { withCurrentYearFilter } from "../years";
import {
  AUTHJS_COOKIE_BASES,
  apexFromHost,
  authCookieNamesToClear,
  dropLiveSessionCookies,
  expireSignedOutMarkerInStore,
  formatSetCookie,
  isLiveSessionSetCookie,
  jwtMayWriteDemoCookie,
  leftoverSessionTokenAfterLogout,
  loginGateRedirect,
  requestSessionTokenCookieNames,
  sessionExpireCookieSpecs,
  setCookieHeaderBytes,
  shouldReturnEmptyAuthSession,
  SIGN_OUT_PATH,
  SIGN_OUT_REDIRECT,
  SIGNED_OUT_COOKIE,
  SIGNED_OUT_MAX_AGE,
  signOutCookieSpecs,
  signOutSetCookieHeaders,
  signedOutBlocksPath,
  signedOutMarkerClearSpecs,
  signedOutMarkerSetSpecs,
} from "./signOutCookies";

const root = process.cwd();
const HEADER_BUDGET_BYTES = 8 * 1024;
const HEADER_BUDGET_LINES = 60;
const LONG_VERCEL_HOST =
  "mcubed-bi-git-cursor-fix-demo-signout-v2-914f-very-long-preview-slot.vercel.app";

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function collectSetCookies() {
  const lines: string[] = [];
  return {
    lines: lines,
    set: function (
      name: string,
      value: string,
      options: {
        path?: string;
        maxAge?: number;
        sameSite?: string;
        secure?: boolean;
        httpOnly?: boolean;
        domain?: string;
      }
    ) {
      lines.push(
        formatSetCookie({
          name: name,
          value: value,
          path: options.path || "/",
          maxAge: options.maxAge == null ? 0 : options.maxAge,
          sameSite: "Lax",
          secure: options.secure,
          httpOnly: options.httpOnly,
          domain: options.domain,
        })
      );
    },
  };
}

test("sign-out expires Auth.js v5 + Demo cookies, one host-only line per name", function () {
  const names = authCookieNamesToClear();
  assert.ok(names.indexOf("authjs.session-token") >= 0);
  assert.ok(names.indexOf("__Secure-authjs.session-token") >= 0);
  assert.ok(names.indexOf("__Secure-authjs.session-token.1") >= 0);
  assert.ok(names.indexOf("__Secure-authjs.session-token.2") >= 0);
  assert.ok(names.indexOf("__Host-authjs.csrf-token") >= 0);
  assert.ok(names.indexOf(DEMO_COOKIE) >= 0);
  assert.equal(names.indexOf("next-auth.session-token") < 0, true);
  assert.equal(names.indexOf("__Secure-authjs.session-token.3") < 0, true);
  assert.equal(names.indexOf("__Secure-authjs.session-token.4") < 0, true);
  for (let i = 0; i < AUTHJS_COOKIE_BASES.length; i++) {
    assert.ok(names.indexOf(AUTHJS_COOKIE_BASES[i]) >= 0, AUTHJS_COOKIE_BASES[i]);
  }

  const hostOnly = sessionExpireCookieSpecs();
  const byName: Record<string, number> = {};
  for (let i = 0; i < hostOnly.length; i++) {
    assert.equal(hostOnly[i].domain, undefined);
    byName[hostOnly[i].name] = (byName[hostOnly[i].name] || 0) + 1;
  }
  assert.equal(byName[DEMO_COOKIE], 1);
  assert.ok(byName["authjs.session-token"] >= 1);
});

test("(a) logout Set-Cookie budget stays under 8 KB / 60 lines", function () {
  const hosts = ["askmike.tools", LONG_VERCEL_HOST];
  for (let h = 0; h < hosts.length; h++) {
    const lines = signOutSetCookieHeaders({ host: hosts[h], setMarker: true });
    const bytes = setCookieHeaderBytes(lines);
    assert.ok(lines.length < HEADER_BUDGET_LINES, hosts[h] + " lines " + lines.length);
    assert.ok(bytes < HEADER_BUDGET_BYTES, hosts[h] + " bytes " + bytes);
  }
});

test("(iii) logout expires session cookies and sets a host-only short marker", function () {
  const specs = signOutCookieSpecs({ host: "askmike.tools", setMarker: true });
  const joined = specs.map(formatSetCookie).join("\n");
  assert.match(joined, /__Secure-authjs\.session-token=; Path=\/; Max-Age=0/);
  assert.match(joined, /authjs\.session-token=; Path=\/; Max-Age=0/);
  assert.match(joined, /mcubed-demo-mode=; Path=\/; Max-Age=0/);
  assert.match(joined, /Domain=askmike\.tools/);
  assert.doesNotMatch(joined, /Domain=\.askmike\.tools/);
  assert.doesNotMatch(joined, /Domain=www\.askmike\.tools/);

  const sessionSecure = specs.filter(function (spec) {
    return spec.name === "__Secure-authjs.session-token";
  });
  assert.ok(sessionSecure.some(function (spec) { return spec.domain === undefined; }));
  assert.ok(sessionSecure.some(function (spec) { return spec.domain === "askmike.tools"; }));
  for (let i = 0; i < sessionSecure.length; i++) {
    assert.equal(sessionSecure[i].secure, true);
    assert.equal(sessionSecure[i].httpOnly, true);
  }

  const plain = specs.filter(function (spec) {
    return spec.name === "authjs.session-token";
  });
  assert.ok(plain.some(function (spec) { return !spec.secure && spec.domain === undefined; }));
  assert.ok(plain.some(function (spec) { return !spec.secure && spec.domain === "askmike.tools"; }));

  const markers = specs.filter(function (spec) {
    return spec.name === SIGNED_OUT_COOKIE && spec.value === "1";
  });
  assert.equal(markers.length, 1);
  assert.equal(markers[0].domain, undefined);
  assert.ok(markers[0].maxAge >= 60 && markers[0].maxAge <= 300);
  assert.equal(SIGNED_OUT_MAX_AGE, 120);

  const logout = read("app/api/auth/logout/route.ts");
  assert.match(logout, /applySignOutCookiesToHeaders/);
  assert.match(logout, /setMarker:\s*true/);
  assert.match(logout, /303/);
  assert.equal(SIGN_OUT_PATH, "/api/auth/logout");
  assert.equal(SIGN_OUT_REDIRECT, "/login");
});

test("(i) leftover Domain=askmike.tools marker is expired on continue; login is never blocked", function () {
  assert.equal(apexFromHost("askmike.tools"), "askmike.tools");
  assert.equal(apexFromHost("www.askmike.tools"), "askmike.tools");
  assert.equal(apexFromHost(LONG_VERCEL_HOST), undefined);

  const specs = signedOutMarkerClearSpecs("askmike.tools");
  assert.equal(specs.length, 2);
  assert.equal(specs[0].domain, undefined);
  assert.equal(specs[1].domain, "askmike.tools");
  for (let i = 0; i < specs.length; i++) {
    assert.equal(specs[i].name, SIGNED_OUT_COOKIE);
    assert.equal(specs[i].value, "");
    assert.equal(specs[i].maxAge, 0);
  }
  const domains = specs.map(function (spec) { return spec.domain; });
  assert.equal(domains.indexOf("www.askmike.tools") < 0, true);
  assert.equal(domains.indexOf(".askmike.tools") < 0, true);

  const store = collectSetCookies();
  expireSignedOutMarkerInStore(store);
  assert.equal(store.lines.length, 1);
  assert.doesNotMatch(store.lines.join("\n"), /Domain=/);
  assert.match(store.lines[0], /askmike-signed-out=; Path=\/; Max-Age=0/);

  assert.equal(
    loginGateRedirect({
      path: "/login/continue",
      method: "GET",
      loggedIn: true,
      tenantId: "yb",
      signedOut: true,
    }),
    null
  );
  assert.equal(
    loginGateRedirect({
      path: "/login",
      method: "POST",
      loggedIn: false,
      signedOut: true,
    }),
    null
  );

  const loginAction = read("app/login/actions.ts");
  assert.match(loginAction, /expireSignedOutMarkerInStore\(\s*cookies\(\)\s*\)/);
  assert.doesNotMatch(loginAction, /restoreSignedOutMarker/);
  assert.doesNotMatch(loginAction, /SIGNED_OUT_COOKIE,\s*"1"/);

  const continuePage = read("app/login/continue/page.tsx");
  assert.match(continuePage, /expireSignedOutMarkerInStore\(\s*cookies\(\)\s*\)/);
});

test("(ii) middleware with a stale marker plus a valid session lets /login/continue through", function () {
  assert.equal(
    loginGateRedirect({
      path: "/login/continue",
      method: "GET",
      loggedIn: true,
      tenantId: "yb",
      signedOut: true,
    }),
    null
  );
  assert.equal(
    loginGateRedirect({
      path: "/login",
      method: "GET",
      loggedIn: true,
      tenantId: "yb",
      signedOut: true,
    }),
    null
  );
  assert.equal(
    loginGateRedirect({
      path: "/login",
      method: "GET",
      loggedIn: true,
      tenantId: "yb",
      signedOut: false,
    }),
    withCurrentYearFilter("/")
  );
  assert.equal(
    loginGateRedirect({
      path: "/login/expired",
      method: "GET",
      loggedIn: true,
      tenantId: "yb",
      signedOut: false,
    }),
    null
  );

  const mw = read("middleware.ts");
  assert.doesNotMatch(mw, /function signedOutResponse/);
  assert.doesNotMatch(mw, /setMarker:\s*true/);
  assert.match(mw, /loginGateRedirect/);
  assert.match(mw, /signedOutBlocksPath/);
  assert.match(mw, /method:\s*req\.method/);
  assert.match(mw, /dropLiveSessionCookies/);
  assert.match(mw, /applySignedOutMarkerExpireToHeaders/);
});

test("(iv) nothing other than logout and /login/expired sets the signed-out marker", function () {
  const setMarker = /setMarker:\s*true/;
  assert.match(read("app/api/auth/logout/route.ts"), setMarker);
  assert.match(read("app/login/expired/route.ts"), setMarker);
  const others = [
    "middleware.ts",
    "app/api/auth/[...nextauth]/route.ts",
    "app/login/actions.ts",
    "auth.ts",
    "app/login/continue/page.tsx",
    "app/lib/format/useDashCacheSession.ts",
  ];
  for (let i = 0; i < others.length; i++) {
    assert.doesNotMatch(read(others[i]), setMarker, others[i] + " must not set the marker");
  }
  const sets = signedOutMarkerSetSpecs();
  assert.equal(sets.length, 1);
  assert.equal(sets[0].domain, undefined);
  assert.equal(sets[0].value, "1");
});

test("jwt demo cookie writes only on login/update with a valid token", function () {
  assert.equal(jwtMayWriteDemoCookie({ hasUser: true, userId: "u1", username: "Demo" }), true);
  assert.equal(jwtMayWriteDemoCookie({ hasUser: false, trigger: "update", userId: "u1" }), true);
  assert.equal(jwtMayWriteDemoCookie({ hasUser: false, trigger: undefined, userId: "u1", username: "Demo" }), false);
  assert.equal(jwtMayWriteDemoCookie({ hasUser: false, userId: "", username: "" }), false);

  const auth = read("auth.ts");
  assert.match(auth, /jwtMayWriteDemoCookie/);
  assert.match(auth, /expireSignedOutMarkerInStore\(\s*cookies\(\)\s*\)/);

  const client = read("app/lib/format/useDashCacheSession.ts");
  assert.match(client, /window\.location\.replace\(SIGN_OUT_PATH\)/);
  assert.doesNotMatch(client, /signOut\s*\(/);
});

test("leftover Demo session chunks after logout must not authenticate GET /", function () {
  // Fails on 251f846: SESSION_CHUNKS stopped at .1, loginGateRedirect returned
  // null for `/`, and GET /api/auth/session (outside the matcher) re-issued
  // the leftover Demo JWT. Marker hid /login; GET / showed Welcome back, Demo.
  const demoJwt =
    "eyJhbGciOiJub25lIn0.eyJ1c2VybmFtZSI6IkRlbW8iLCJmb3JjZURlbW8iOnRydWUsInVzZXJJZCI6ImRlbW8ifQ.";
  const demoJar = [
    "__Secure-authjs.session-token.0=" + demoJwt.slice(0, 24),
    "__Secure-authjs.session-token.1=" + demoJwt.slice(24, 48),
    "__Secure-authjs.session-token.2=" + demoJwt.slice(48),
    "askmike-signed-out=1",
  ].join("; ");

  assert.equal(leftoverSessionTokenAfterLogout(demoJar), "");
  assert.equal(
    leftoverSessionTokenAfterLogout("__Secure-authjs.session-token.2=" + demoJwt + "; askmike-signed-out=1"),
    ""
  );

  assert.equal(signedOutBlocksPath({ path: "/", method: "GET", signedOut: true }), true);
  assert.equal(signedOutBlocksPath({ path: "/invoices", method: "GET", signedOut: true }), true);
  assert.equal(signedOutBlocksPath({ path: "/api/nav/group-default-report", method: "GET", signedOut: true }), true);
  assert.equal(signedOutBlocksPath({ path: "/login", method: "GET", signedOut: true }), false);
  assert.equal(signedOutBlocksPath({ path: "/login", method: "POST", signedOut: true }), false);
  assert.equal(signedOutBlocksPath({ path: "/login/continue", method: "GET", signedOut: true }), false);
  assert.equal(signedOutBlocksPath({ path: "/login/expired", method: "GET", signedOut: true }), false);
  assert.equal(signedOutBlocksPath({ path: "/login/select-tenant", method: "GET", signedOut: true }), true);
  assert.equal(signedOutBlocksPath({ path: "/", method: "GET", signedOut: false }), false);

  assert.equal(
    shouldReturnEmptyAuthSession({
      path: "/api/auth/session",
      method: "GET",
      cookieHeader: "askmike-signed-out=1; __Secure-authjs.session-token.2=" + demoJwt,
    }),
    true
  );
  assert.equal(
    shouldReturnEmptyAuthSession({
      path: "/api/auth/session",
      method: "GET",
      cookieHeader: "__Secure-authjs.session-token=" + demoJwt,
    }),
    false
  );

  const mw = read("middleware.ts");
  assert.match(mw, /signedOutBlocksPath/);
  assert.match(mw, /sessionLoggedIn/);

  const nextAuth = read("app/api/auth/[...nextauth]/route.ts");
  assert.match(nextAuth, /shouldReturnEmptyAuthSession/);
  assert.match(nextAuth, /setMarker:\s*false/);
  assert.doesNotMatch(nextAuth, /setMarker:\s*true/);

  const shell = read("app/components/AppShell.tsx");
  assert.match(shell, /LOGIN_FORM_SESSION_PROVIDER_PROPS/);
  assert.match(shell, /session:\s*null/);
  assert.match(shell, /refetchOnWindowFocus:\s*false/);
  assert.match(shell, /refetchInterval:\s*0/);
  assert.match(shell, /SessionProvider/);
  assert.doesNotMatch(shell, /skipSessionProvider/);
});

test("logout expires request session-token chunks .0 through .7 under 8 KB", function () {
  const parts: string[] = [];
  for (let i = 0; i <= 7; i++) {
    parts.push("__Secure-authjs.session-token." + i + "=chunk" + i);
  }
  const cookieHeader = parts.join("; ");
  const extra = requestSessionTokenCookieNames(cookieHeader);
  assert.equal(extra.length, 8);

  const lines = signOutSetCookieHeaders({
    host: "askmike.tools",
    setMarker: true,
    cookieHeader: cookieHeader,
  });
  const joined = lines.join("\n");
  for (let i = 0; i <= 7; i++) {
    assert.match(
      joined,
      new RegExp("__Secure-authjs\\.session-token\\." + i + "=; Path=/; Max-Age=0")
    );
  }
  const bytes = setCookieHeaderBytes(lines);
  assert.ok(bytes < HEADER_BUDGET_BYTES, "bytes " + bytes);
  assert.ok(lines.length < HEADER_BUDGET_LINES, "lines " + lines.length);
  assert.equal(leftoverSessionTokenAfterLogout(cookieHeader + "; askmike-signed-out=1"), "");
});

test("middleware drops live session Set-Cookie while the signed-out marker is present", function () {
  assert.equal(isLiveSessionSetCookie("__Secure-authjs.session-token=abc; Path=/; Secure"), true);
  assert.equal(
    isLiveSessionSetCookie("__Secure-authjs.session-token=; Path=/; Max-Age=0; Secure"),
    false
  );
  const headers = new Headers();
  headers.append("Set-Cookie", "__Secure-authjs.session-token=rolling; Path=/; Secure; HttpOnly");
  headers.append("Set-Cookie", "mcubed-demo-mode=; Path=/; Max-Age=0");
  dropLiveSessionCookies(headers);
  const kept = headers.getSetCookie ? headers.getSetCookie().join("\n") : String(headers.get("set-cookie"));
  assert.doesNotMatch(kept, /session-token=rolling/);
  assert.match(kept, /mcubed-demo-mode=/);
});
