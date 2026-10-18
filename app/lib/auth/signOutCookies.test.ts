import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_COOKIE } from "../demo/persist";
import {
  AUTHJS_COOKIE_BASES,
  authCookieNamesToClear,
  authSessionShouldReturnEmpty,
  cookieHostsFor,
  formatSetCookie,
  hasSignedOutMarker,
  hasSignedOutMarkerFromCookieHeader,
  loginGateRedirect,
  SIGN_OUT_PATH,
  SIGN_OUT_REDIRECT,
  SIGNED_OUT_COOKIE,
  signOutCookieSpecs,
  signOutSetCookieHeaders,
} from "./signOutCookies";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function specFor(name: string, opts?: { secure?: boolean; httpOnly?: boolean; domain?: string }) {
  const specs = signOutCookieSpecs({ host: "www.askmike.tools", setMarker: true });
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    if (spec.name !== name) continue;
    if (opts && "secure" in opts && !!spec.secure !== !!opts.secure) continue;
    if (opts && "httpOnly" in opts && !!spec.httpOnly !== !!opts.httpOnly) continue;
    if (opts && "domain" in opts && spec.domain !== opts.domain) continue;
    return spec;
  }
  return null;
}

test("sign-out expires every cookie login and Demo Mode set, with matching Path/SameSite/Secure", function () {
  const names = authCookieNamesToClear();
  assert.ok(names.indexOf("authjs.session-token") >= 0);
  assert.ok(names.indexOf("__Secure-authjs.session-token") >= 0);
  assert.ok(names.indexOf("__Secure-authjs.session-token.1") >= 0);
  assert.ok(names.indexOf("__Host-authjs.csrf-token") >= 0);
  assert.ok(names.indexOf("authjs.callback-url") >= 0);
  assert.ok(names.indexOf(DEMO_COOKIE) >= 0);
  assert.equal(DEMO_COOKIE, "mcubed-demo-mode");
  for (let i = 0; i < AUTHJS_COOKIE_BASES.length; i++) {
    assert.ok(names.indexOf(AUTHJS_COOKIE_BASES[i]) >= 0, AUTHJS_COOKIE_BASES[i]);
  }

  const sessionSecure = specFor("__Secure-authjs.session-token", { secure: true, httpOnly: true });
  assert.ok(sessionSecure);
  assert.equal(sessionSecure.path, "/");
  assert.equal(sessionSecure.maxAge, 0);
  assert.equal(sessionSecure.sameSite, "Lax");
  assert.equal(sessionSecure.secure, true);
  assert.equal(sessionSecure.httpOnly, true);
  assert.match(formatSetCookie(sessionSecure), /Path=\//);
  assert.match(formatSetCookie(sessionSecure), /Max-Age=0/);
  assert.match(formatSetCookie(sessionSecure), /SameSite=Lax/);
  assert.match(formatSetCookie(sessionSecure), /Secure/);
  assert.match(formatSetCookie(sessionSecure), /HttpOnly/);

  const sessionDev = specFor("authjs.session-token", { httpOnly: true, secure: false });
  assert.ok(sessionDev);
  assert.equal(sessionDev.path, "/");
  assert.equal(sessionDev.maxAge, 0);
  assert.equal(sessionDev.httpOnly, true);
  assert.equal(!!sessionDev.secure, false);

  const demo = specFor(DEMO_COOKIE, { secure: false, httpOnly: false });
  assert.ok(demo);
  assert.equal(demo.path, "/");
  assert.equal(demo.maxAge, 0);
  assert.equal(demo.sameSite, "Lax");
  assert.equal(!!demo.httpOnly, false);
  const demoLine = formatSetCookie(demo);
  assert.match(demoLine, /mcubed-demo-mode=;/);
  assert.match(demoLine, /Path=\//);
  assert.match(demoLine, /Max-Age=0/);
  assert.match(demoLine, /SameSite=Lax/);
  assert.doesNotMatch(demoLine, /HttpOnly/);
});

test("www vs apex host-only cookies are both expired and the signed-out marker is stamped", function () {
  const hosts = cookieHostsFor("www.askmike.tools");
  assert.ok(hosts.indexOf(undefined) >= 0);
  assert.ok(hosts.indexOf("www.askmike.tools") >= 0);
  assert.ok(hosts.indexOf("askmike.tools") >= 0);
  assert.ok(hosts.indexOf(".askmike.tools") >= 0);

  const apex = specFor("__Secure-authjs.session-token", {
    secure: true,
    httpOnly: true,
    domain: "askmike.tools",
  });
  const www = specFor("__Secure-authjs.session-token", {
    secure: true,
    httpOnly: true,
    domain: "www.askmike.tools",
  });
  const dotted = specFor("__Secure-authjs.session-token", {
    secure: true,
    httpOnly: true,
    domain: ".askmike.tools",
  });
  const hostOnly = specFor("__Secure-authjs.session-token", { secure: true, httpOnly: true, domain: undefined });
  assert.ok(apex);
  assert.ok(www);
  assert.ok(dotted);
  assert.ok(hostOnly);

  const headers = signOutSetCookieHeaders({ host: "www.askmike.tools", setMarker: true });
  const joined = headers.join("\n");
  assert.match(joined, new RegExp(SIGNED_OUT_COOKIE + "=1"));
  assert.match(joined, /__Secure-authjs\.session-token=; Path=\/; Max-Age=0/);
  assert.match(joined, /mcubed-demo-mode=; Path=\/; Max-Age=0/);
});

test("old /login bounce: leftover session + signed-out marker must stay on /login", function () {
  const oldBounce =
    loginGateRedirect({ path: "/login", loggedIn: true, tenantId: "yb", signedOut: false }) === "/" &&
    loginGateRedirect({ path: "/login", loggedIn: true, tenantId: "yb", signedOut: true }) === "/";
  assert.equal(oldBounce, false, "signed-out Demo must not bounce /login → /");

  assert.equal(
    loginGateRedirect({ path: "/login", loggedIn: true, tenantId: "t1", signedOut: false }),
    "/"
  );
  assert.equal(
    loginGateRedirect({ path: "/login", loggedIn: true, tenantId: "t1", signedOut: true }),
    null
  );
  assert.equal(
    loginGateRedirect({ path: "/login", loggedIn: false, tenantId: "", signedOut: true }),
    null
  );
  assert.equal(
    loginGateRedirect({ path: "/login", loggedIn: false, signedOut: false }),
    null
  );
  assert.equal(
    loginGateRedirect({ path: "/login", loggedIn: true, tenantId: "", signedOut: false }),
    "/login/select-tenant"
  );
  assert.equal(
    loginGateRedirect({
      path: "/login/continue",
      loggedIn: false,
      tenantId: "t1",
      signedOut: true,
    }),
    "/login"
  );

  const mw = read("middleware.ts");
  assert.match(mw, /function signedOutResponse/);
  assert.match(mw, /hasSignedOutMarker/);
  assert.doesNotMatch(mw, /export default auth\(/);
  assert.match(read("app/lib/format/useDashCacheSession.ts"), /window\.location\.replace\(SIGN_OUT_PATH\)/);
});

test("demo marker alone does not authenticate; session GET is empty after sign-out", function () {
  assert.equal(hasSignedOutMarker("1"), true);
  assert.equal(hasSignedOutMarker("0"), false);
  assert.equal(hasSignedOutMarker(""), false);
  assert.equal(hasSignedOutMarker(undefined), false);
  assert.equal(
    hasSignedOutMarkerFromCookieHeader("mcubed-demo-mode=1; authjs.session-token=abc"),
    false
  );
  assert.equal(
    hasSignedOutMarkerFromCookieHeader("mcubed-demo-mode=1; askmike-signed-out=1"),
    true
  );
  assert.equal(authSessionShouldReturnEmpty({ signedOut: false }), false);
  assert.equal(authSessionShouldReturnEmpty({ signedOut: true, pathname: "/api/auth/session" }), true);
  assert.equal(authSessionShouldReturnEmpty({ signedOut: true, pathname: "/api/auth/signin" }), false);
});

test("logout route clears cookies then 303s to /login; client hard-navigates; jwt skips demo write after sign-out", function () {
  const logout = read("app/api/auth/logout/route.ts");
  assert.match(logout, /applySignOutCookiesToHeaders/);
  assert.match(logout, /setMarker:\s*true/);
  assert.match(logout, /NextResponse\.redirect/);
  assert.match(logout, /303/);
  assert.match(logout, /SIGN_OUT_REDIRECT/);
  assert.match(logout, /export function GET/);
  assert.match(logout, /export function POST/);

  const client = read("app/lib/format/useDashCacheSession.ts");
  assert.match(client, /window\.location\.replace\(SIGN_OUT_PATH\)/);
  assert.match(client, /clearStoredDemoMode/);
  assert.doesNotMatch(client, /signOut\s*\(/);
  assert.equal(SIGN_OUT_PATH, "/api/auth/logout");
  assert.equal(SIGN_OUT_REDIRECT, "/login");

  const auth = read("auth.ts");
  assert.match(auth, /signedOutFromCookieStore\(\)/);
  assert.match(auth, /if \(signedOutFromCookieStore\(\)\) return;/);
  assert.match(auth, /clearSignedOutMarkerCookie\(\)/);

  const mw = read("middleware.ts");
  assert.match(mw, /loginGateRedirect/);
  assert.match(mw, /SIGNED_OUT_COOKIE/);
  assert.match(mw, /function signedOutResponse/);
  assert.match(mw, /hasSignedOutMarker\(req\.cookies\.get\(SIGNED_OUT_COOKIE\)\?\.value\)/);
  assert.match(mw, /return authMiddleware\(req, event\)/);
  assert.doesNotMatch(mw, /export default auth\(/);

  const handlers = read("app/api/auth/[...nextauth]/route.ts");
  assert.match(handlers, /authSessionShouldReturnEmpty/);
  assert.match(handlers, /NextResponse\.json\(\{\}\)/);

  const loginPage = read("app/login/page.tsx");
  assert.doesNotMatch(loginPage, /searchParams/);
  assert.doesNotMatch(loginPage, /useEffect/);
  assert.doesNotMatch(loginPage, /signIn\(/);
  assert.doesNotMatch(loginPage, /demo=/);
  assert.match(loginPage, /loginAction/);

  const loginAction = read("app/login/actions.ts");
  assert.match(loginAction, /clearSignedOutMarker/);
  assert.match(loginAction, /restoreSignedOutMarker/);
  assert.match(loginAction, /redirectTo: "\/login\/continue"/);
});
