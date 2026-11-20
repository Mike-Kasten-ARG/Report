/**
 * Live-user Auth.js session + Home page gate (follow-up to #459).
 * Inactive / deleted → empty /api/auth/session and /login/expired
 * (clears leftover JWT cookies, then 303 /login). Revoked login tenant →
 * /login/select-tenant. Active users stay put.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { withCurrentYearFilter } from "../years";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

const redirects: string[] = [];

mock.module("next/navigation", {
  namedExports: {
    redirect: function (url: string) {
      redirects.push(String(url || ""));
      const err = new Error("NEXT_REDIRECT");
      (err as { digest?: string }).digest = "NEXT_REDIRECT;replace;" + url + ";307;";
      throw err;
    },
  },
});

mock.module("next/headers", {
  namedExports: {
    cookies: function () {
      return {
        get: function () {
          return undefined;
        },
        set: function () {},
      };
    },
  },
});

mock.module(new URL("../groupDefaultReport/index.ts", import.meta.url).href, {
  namedExports: {
    applyGroupDefaultHrefs: function (tiles: unknown) {
      return tiles;
    },
    listResolvedGroupDefaultHrefs: async function () {
      return {};
    },
  },
});

let Home: typeof import("../../page").default;
let BiLayout: typeof import("../../bi/layout").default;
let WarehouseDashLayout: typeof import("../../warehouse-dash/layout").default;
let requireLiveSessionOrRedirect: typeof import("./requireProductPage").requireLiveSessionOrRedirect;
let requireProductPage: typeof import("./requireProductPage").requireProductPage;
let requireMasterPage: typeof import("./requireMasterPage").requireMasterPage;
let requireAskMikeAdminPage: typeof import("./askMikeAdminGate").requireAskMikeAdminPage;
let expiredGET: typeof import("../../login/expired/route").GET;
let loginGateRedirect: typeof import("./signOutCookies").loginGateRedirect;
let signedOutBlocksPath: typeof import("./signOutCookies").signedOutBlocksPath;
let leftoverSessionTokenAfterLogout: typeof import("./signOutCookies").leftoverSessionTokenAfterLogout;
let SIGNED_OUT_COOKIE: typeof import("./signOutCookies").SIGNED_OUT_COOKIE;
let LOGIN_EXPIRED_PATH: typeof import("./signOutCookies").LOGIN_EXPIRED_PATH;
let sessionIfLiveUser: typeof import("./liveSessionUser").sessionIfLiveUser;
let jwtTokenIfLiveUser: typeof import("./liveSessionUser").jwtTokenIfLiveUser;
let emptyAuthSession: typeof import("./liveSessionUser").emptyAuthSession;
let runWithFindLiveSessionUserForTests: typeof import("./liveSessionUser").runWithFindLiveSessionUserForTests;
let setEmailSessionKeepQueryForTests: typeof import("./sessionEpoch").setEmailSessionKeepQueryForTests;
let clearEmailSessionKeepCache: typeof import("./sessionEpoch").clearEmailSessionKeepCache;
let setSessionAuthForTests: typeof import("./sessionTenant").setSessionAuthForTests;
let setTenantScopeReadersForTests: typeof import("../tenant-scope").setTenantScopeReadersForTests;
let clearLiveMembershipCacheForTests: typeof import("../tenant-scope").clearLiveMembershipCacheForTests;
let resetRequestSalesmanScopeForTests: typeof import("./salesmanRequestScope").resetRequestSalesmanScopeForTests;
let resetRequestTenantScopeForTests: typeof import("./tenantRequestScope").resetRequestTenantScopeForTests;

before(async function () {
  const live = await import("./liveSessionUser");
  sessionIfLiveUser = live.sessionIfLiveUser;
  jwtTokenIfLiveUser = live.jwtTokenIfLiveUser;
  emptyAuthSession = live.emptyAuthSession;
  runWithFindLiveSessionUserForTests = live.runWithFindLiveSessionUserForTests;
  const epoch = await import("./sessionEpoch");
  setEmailSessionKeepQueryForTests = epoch.setEmailSessionKeepQueryForTests;
  clearEmailSessionKeepCache = epoch.clearEmailSessionKeepCache;
  const sessionMod = await import("./sessionTenant");
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  const scopeMod = await import("../tenant-scope");
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  clearLiveMembershipCacheForTests = scopeMod.clearLiveMembershipCacheForTests;
  resetRequestSalesmanScopeForTests = (await import("./salesmanRequestScope")).resetRequestSalesmanScopeForTests;
  resetRequestTenantScopeForTests = (await import("./tenantRequestScope")).resetRequestTenantScopeForTests;
  const pageGate = await import("./requireProductPage");
  requireLiveSessionOrRedirect = pageGate.requireLiveSessionOrRedirect;
  requireProductPage = pageGate.requireProductPage;
  requireMasterPage = (await import("./requireMasterPage")).requireMasterPage;
  requireAskMikeAdminPage = (await import("./askMikeAdminGate")).requireAskMikeAdminPage;
  expiredGET = (await import("../../login/expired/route")).GET;
  const cookies = await import("./signOutCookies");
  loginGateRedirect = cookies.loginGateRedirect;
  signedOutBlocksPath = cookies.signedOutBlocksPath;
  leftoverSessionTokenAfterLogout = cookies.leftoverSessionTokenAfterLogout;
  SIGNED_OUT_COOKIE = cookies.SIGNED_OUT_COOKIE;
  LOGIN_EXPIRED_PATH = cookies.LOGIN_EXPIRED_PATH;
  Home = (await import("../../page")).default;
  BiLayout = (await import("../../bi/layout")).default;
  WarehouseDashLayout = (await import("../../warehouse-dash/layout")).default;
});

function sessionUser(partial?: Record<string, unknown>) {
  return {
    userId: USER_ID,
    username: "pat",
    isMaster: false,
    forceDemo: false,
    demoMode: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: "all",
    allowedTenantIds: [CPG_ID, BF_ID],
    allowedTabs: ["invoice-dash"],
    allowedProducts: ["bi", "crm", "collections"],
    userType: "tenant_admin",
    slsmanCodes: [],
    hasGlAccess: true,
    ...partial,
  };
}

function authSession(partial?: Record<string, unknown>) {
  return {
    expires: "2099-01-01T00:00:00.000Z",
    user: sessionUser(partial),
  };
}

function installMemberships(rows: { id: string; tag: string; name: string }[]) {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return rows.slice();
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
    productAccess: async function () {
      return ["bi", "crm", "collections"];
    },
  });
}

function isRedirect(e: unknown, path: string) {
  const err = e as { message?: string; digest?: string };
  const text = String((err && err.digest) || (err && err.message) || "");
  return text.indexOf("NEXT_REDIRECT") >= 0 && text.indexOf(path) >= 0;
}

afterEach(function () {
  redirects.length = 0;
  setSessionAuthForTests(null);
  setTenantScopeReadersForTests(null);
  clearLiveMembershipCacheForTests();
  resetRequestSalesmanScopeForTests();
  resetRequestTenantScopeForTests();
  if (setEmailSessionKeepQueryForTests) setEmailSessionKeepQueryForTests(null);
  if (clearEmailSessionKeepCache) clearEmailSessionKeepCache();
});

test("inactive user gets an empty /api/auth/session; active user is unchanged", async function () {
  const live = authSession();
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: false };
    },
    async function () {
      const emptied = await sessionIfLiveUser(live);
      assert.equal(emptied.user, undefined);
      assert.equal(emptied.expires, live.expires);
      assert.equal(await jwtTokenIfLiveUser({ userId: USER_ID }), null);
    }
  );

  await runWithFindLiveSessionUserForTests(
    async function () {
      return null;
    },
    async function () {
      const emptied = await sessionIfLiveUser(authSession());
      assert.deepEqual(emptied, emptyAuthSession(live));
      assert.equal(await jwtTokenIfLiveUser({ userId: USER_ID }), null);
    }
  );

  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: true };
    },
    async function () {
      const kept = await sessionIfLiveUser(live);
      assert.equal(kept, live);
      assert.equal((kept as typeof live).user.username, "pat");
      const token = { userId: USER_ID, username: "pat" };
      assert.equal(await jwtTokenIfLiveUser(token), token);
    }
  );
});

test("admin email change (actor ≠ entity) rejects the target JWT; self-serve keeps the current sid", async function () {
  const KEEP_SID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const OTHER_SID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
  const liveUser = async function () {
    return { id: USER_ID, active: true };
  };
  await runWithFindLiveSessionUserForTests(liveUser, async function () {
    setEmailSessionKeepQueryForTests(async function () {
      return { keepSid: "", revokedAtSec: 2000 };
    });
    const old = { userId: USER_ID, sid: KEEP_SID, iat: 100 };
    assert.equal(await jwtTokenIfLiveUser(old), null);
    const later = { userId: USER_ID, sid: KEEP_SID, iat: 2000 };
    assert.equal(await jwtTokenIfLiveUser(later), later);

    clearEmailSessionKeepCache(USER_ID);
    setEmailSessionKeepQueryForTests(async function () {
      return { keepSid: KEEP_SID, revokedAtSec: 2000 };
    });
    const current = { userId: USER_ID, sid: KEEP_SID, iat: 100 };
    assert.equal(await jwtTokenIfLiveUser(current), current);
    const other = { userId: USER_ID, sid: OTHER_SID, iat: 100 };
    assert.equal(await jwtTokenIfLiveUser(other), null);
  });
});

test("app/page redirects an inactive user to /login/expired and a revoked tenant to select-tenant", async function () {
  installMemberships([CPG, BF]);
  setSessionAuthForTests(async function () {
    return { user: sessionUser() };
  });

  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: false };
    },
    async function () {
      await assert.rejects(
        function () {
          return Home();
        },
        function (e: unknown) {
          return isRedirect(e, LOGIN_EXPIRED_PATH);
        }
      );
    }
  );
  assert.ok(redirects.indexOf(LOGIN_EXPIRED_PATH) >= 0);

  redirects.length = 0;
  installMemberships([BF]);
  setSessionAuthForTests(async function () {
    return { user: sessionUser() };
  });
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: true };
    },
    async function () {
      await assert.rejects(
        function () {
          return Home();
        },
        function (e: unknown) {
          return isRedirect(e, "/login/select-tenant");
        }
      );
    }
  );
  assert.ok(redirects.indexOf("/login/select-tenant") >= 0);
});

test("inactive leftover JWT: Home, products, and remaining gated pages each end at /login in ≤3 hops with no cycle", async function () {
  const leftoverJwt =
    "__Secure-authjs.session-token.0=chunk0; __Secure-authjs.session-token.1=chunk1; " +
    "__Secure-authjs.session-token.2=chunk2; authjs.session-token=plain";

  async function assertEntryClearsToLogin(entry: string, hit: () => Promise<unknown>) {
    redirects.length = 0;
    installMemberships([CPG, BF]);
    setSessionAuthForTests(async function () {
      return { user: sessionUser() };
    });
    await runWithFindLiveSessionUserForTests(
      async function () {
        return { id: USER_ID, active: false };
      },
      async function () {
        await assert.rejects(hit, function (e: unknown) {
          return isRedirect(e, LOGIN_EXPIRED_PATH);
        });
      }
    );

    const hops = [entry, LOGIN_EXPIRED_PATH];
    assert.equal(redirects.indexOf("/login") < 0, true, entry + " must not bounce to /login before cookies clear");
    assert.equal(
      loginGateRedirect({
        path: "/login",
        method: "GET",
        loggedIn: true,
        tenantId: CPG_ID,
        tenantSelection: "all",
        signedOut: false,
      }),
      withCurrentYearFilter("/"),
      entry + ": leftover JWT on /login still bounces home with the current year"
    );
    assert.equal(
      loginGateRedirect({
        path: LOGIN_EXPIRED_PATH,
        method: "GET",
        loggedIn: true,
        tenantId: CPG_ID,
        tenantSelection: "all",
        signedOut: false,
      }),
      null
    );

    const res = expiredGET(
      new NextRequest("https://askmike.tools" + LOGIN_EXPIRED_PATH, {
        method: "GET",
        headers: { cookie: leftoverJwt, host: "askmike.tools" },
      })
    );
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "https://askmike.tools/login");
    hops.push("/login");

    const setCookies =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : [String(res.headers.get("set-cookie") || "")];
    const joined = setCookies.join("\n");
    assert.match(joined, /__Secure-authjs\.session-token=; Path=\/; Max-Age=0/);
    assert.match(joined, /__Secure-authjs\.session-token\.0=; Path=\/; Max-Age=0/);
    assert.match(joined, /__Secure-authjs\.session-token\.1=; Path=\/; Max-Age=0/);
    assert.match(joined, /__Secure-authjs\.session-token\.2=; Path=\/; Max-Age=0/);
    assert.match(joined, /authjs\.session-token=; Path=\/; Max-Age=0/);
    assert.match(joined, new RegExp(SIGNED_OUT_COOKIE + "=1"));
    assert.equal(leftoverSessionTokenAfterLogout(leftoverJwt + "; " + SIGNED_OUT_COOKIE + "=1"), "");

    assert.equal(
      loginGateRedirect({
        path: "/login",
        method: "GET",
        loggedIn: true,
        tenantId: CPG_ID,
        tenantSelection: "all",
        signedOut: true,
      }),
      null
    );
    assert.equal(signedOutBlocksPath({ path: entry, method: "GET", signedOut: true }), true);
    assert.ok(hops.length <= 3, entry + " hops " + hops.join(" → "));
    const seen: Record<string, boolean> = {};
    for (let i = 0; i < hops.length; i++) {
      assert.equal(seen[hops[i]], undefined, entry + " cycle at " + hops[i] + " (" + hops.join(" → ") + ")");
      seen[hops[i]] = true;
    }
    assert.equal(hops[hops.length - 1], "/login");
  }

  await assertEntryClearsToLogin("/", function () {
    return Home();
  });
  await assertEntryClearsToLogin("/bi", function () {
    return BiLayout({ children: null });
  });
  await assertEntryClearsToLogin("/crm", function () {
    return requireProductPage("crm");
  });
  await assertEntryClearsToLogin("/collections", function () {
    return requireProductPage("collections");
  });
  await assertEntryClearsToLogin("/invoice-dash", function () {
    return requireProductPage("bi");
  });
  await assertEntryClearsToLogin("/what-if", function () {
    return requireProductPage("bi");
  });
  await assertEntryClearsToLogin("/warehouse-dash", function () {
    return WarehouseDashLayout({ children: null });
  });
  await assertEntryClearsToLogin("/settings", function () {
    return requireLiveSessionOrRedirect();
  });
  await assertEntryClearsToLogin("/profile", function () {
    return requireLiveSessionOrRedirect();
  });
  await assertEntryClearsToLogin("/no-access", function () {
    return requireLiveSessionOrRedirect();
  });
  await assertEntryClearsToLogin("/cycle-count", function () {
    return requireMasterPage();
  });
  await assertEntryClearsToLogin("/truck-routing", function () {
    return requireMasterPage();
  });
  await assertEntryClearsToLogin("/admin", function () {
    return requireAskMikeAdminPage();
  });
  await assertEntryClearsToLogin("/master-settings", function () {
    return requireMasterPage();
  });
});

test("/login/expired only clears cookies when a session-token is present; Location uses request.url", function () {
  const leftoverJwt =
    "__Secure-authjs.session-token.0=chunk0; __Secure-authjs.session-token.1=chunk1; " +
    "__Secure-authjs.session-token.2=chunk2; authjs.session-token=plain";

  function setCookieLines(res: Response) {
    const lines =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : [String(res.headers.get("set-cookie") || "")];
    return lines.join("\n");
  }

  const withToken = expiredGET(
    new NextRequest("https://askmike.tools" + LOGIN_EXPIRED_PATH + "?next=https://evil.example", {
      method: "GET",
      headers: { cookie: leftoverJwt, host: "evil.example" },
    })
  );
  assert.equal(withToken.status, 303);
  assert.equal(withToken.headers.get("location"), "https://askmike.tools/login");
  const cleared = setCookieLines(withToken);
  assert.match(cleared, /__Secure-authjs\.session-token=; Path=\/; Max-Age=0/);
  assert.match(cleared, /authjs\.session-token=; Path=\/; Max-Age=0/);
  assert.match(cleared, new RegExp(SIGNED_OUT_COOKIE + "=1"));

  const noToken = expiredGET(
    new NextRequest("https://askmike.tools" + LOGIN_EXPIRED_PATH, {
      method: "GET",
      headers: { cookie: "theme=dark", host: "evil.example" },
    })
  );
  assert.equal(noToken.status, 303);
  assert.equal(noToken.headers.get("location"), "https://askmike.tools/login");
  assert.equal(setCookieLines(noToken).trim(), "");

  const bare = expiredGET(new NextRequest("https://preview.example" + LOGIN_EXPIRED_PATH, { method: "GET" }));
  assert.equal(bare.status, 303);
  assert.equal(bare.headers.get("location"), "https://preview.example/login");
  assert.equal(setCookieLines(bare).trim(), "");
});

test("app/page leaves an active user on Home; masters skip membership revoke", async function () {
  installMemberships([CPG, BF]);
  setSessionAuthForTests(async function () {
    return { user: sessionUser() };
  });
  const kept = await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: true };
    },
    function () {
      return requireLiveSessionOrRedirect();
    }
  );
  assert.equal(redirects.length, 0);
  assert.ok(kept && kept.user);
  assert.equal(kept.user.username, "pat");
  assert.equal(kept.user.userId, USER_ID);

  installMemberships([BF]);
  setSessionAuthForTests(async function () {
    return { user: sessionUser({ isMaster: true }) };
  });
  const master = await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: true };
    },
    function () {
      return requireLiveSessionOrRedirect();
    }
  );
  assert.equal(redirects.length, 0);
  assert.ok(master && master.user);
  assert.equal(master.user.isMaster, true);
  assert.equal(master.user.username, "pat");
});

test("Node auth callbacks re-check the live user; Edge middleware stays JWT-only", async function () {
  const auth = readFileSync(new URL("../../../auth.ts", import.meta.url), "utf8");
  const authConfig = readFileSync(new URL("../../../auth.config.ts", import.meta.url), "utf8");
  const middleware = readFileSync(new URL("../../../middleware.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../../page.tsx", import.meta.url), "utf8");
  const live = readFileSync(new URL("./liveSessionUser.ts", import.meta.url), "utf8");

  assert.match(auth, /jwtTokenIfLiveUser/);
  assert.match(auth, /sessionIfLiveUser/);
  assert.match(auth, /if \(!liveToken\) return null/);
  assert.match(auth, /token\.sid = randomUUID\(\)/);
  assert.match(live, /lookupEmailSessionKeep/);
  assert.match(live, /emailSessionStillValid/);
  assert.match(auth, /async session\(/);
  assert.doesNotMatch(authConfig, /liveSessionUser|lookupLiveSessionUser|sessionIfLiveUser|jwtTokenIfLiveUser/);
  assert.doesNotMatch(middleware, /liveSessionUser|lookupLiveSessionUser|assertLiveSessionUser|getSql/);
  assert.match(middleware, /\/login\/expired/);
  assert.match(page, /requireLiveSessionOrRedirect/);
  assert.match(page, /overlayTenantLabel/);
  assert.match(page, /tabAccessFromUser/);
  const gate = readFileSync(new URL("./requireProductPage.ts", import.meta.url), "utf8");
  assert.match(gate, /LOGIN_EXPIRED_PATH/);
  assert.doesNotMatch(gate, /session as Session/);
  const { PRODUCT_ACCESS_IDS } = await import("./productAccess");
  for (let i = 0; i < PRODUCT_ACCESS_IDS.length; i++) {
    const id = PRODUCT_ACCESS_IDS[i];
    assert.match(
      readFileSync(new URL("../../" + id + "/layout.tsx", import.meta.url), "utf8"),
      new RegExp("requireProductPage\\(\"" + id + "\"\\)")
    );
  }
  const expired = readFileSync(new URL("../../login/expired/route.ts", import.meta.url), "utf8");
  assert.match(expired, /setMarker:\s*true/);
  assert.match(expired, /requestSessionTokenCookieNames/);
  assert.match(expired, /303/);
  assert.doesNotMatch(expired, /url\.host\s*=/);
  assert.match(live, /emptyAuthSession/);
  assert.match(live, /GET \/api\/auth\/session/);
  const masterGate = readFileSync(new URL("./requireMasterPage.ts", import.meta.url), "utf8");
  const adminGate = readFileSync(new URL("./askMikeAdminGate.ts", import.meta.url), "utf8");
  assert.match(masterGate, /requireLiveSessionOrRedirect/);
  assert.match(adminGate, /requireLiveSessionOrRedirect/);
});

/** Public RSC files that must not run the live user/membership gate. */
const PUBLIC_LIVE_GATE_ALLOWLIST = [
  "app/layout.tsx",
  "app/login/layout.tsx",
  "app/login/page.tsx",
  "app/login/continue/page.tsx",
  "app/login/select-tenant/page.tsx",
  "app/privacy/page.tsx",
  "app/privacy-policy/page.tsx",
  "app/terms/page.tsx",
  "app/terms-of-service/page.tsx",
  "app/legal/page.tsx",
  "app/legal/[slug]/page.tsx",
  "app/legal/privacy/page.tsx",
  "app/legal/ai-data/page.tsx",
  "app/legal/security/page.tsx",
  "app/legal/subprocessors/page.tsx",
  "app/forbidden/page.tsx",
];

const LIVE_GATE_CALL_RE =
  /requireLiveSessionOrRedirect\s*\(|requireProductPage\s*\(|requireMasterPage\s*\(|requireAskMikeAdminPage\s*\(/;

function walkAppPageAndLayoutFiles(dir: string, out: string[]) {
  const names = readdirSync(dir);
  for (let i = 0; i < names.length; i++) {
    const full = join(dir, names[i]);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkAppPageAndLayoutFiles(full, out);
      continue;
    }
    if (names[i] === "page.tsx" || names[i] === "layout.tsx") {
      out.push(full.slice(process.cwd().length + 1).split("\\").join("/"));
    }
  }
}

function ancestorLayoutRels(relFile: string) {
  const parts = relFile.split("/");
  parts.pop();
  const layouts: string[] = [];
  while (parts.length >= 1) {
    layouts.push(parts.join("/") + "/layout.tsx");
    if (parts.length === 1) break;
    parts.pop();
  }
  return layouts;
}

test("every authenticated app page is covered by the live user/membership gate", function () {
  const root = process.cwd();
  const files: string[] = [];
  walkAppPageAndLayoutFiles(join(root, "app"), files);
  files.sort();
  assert.ok(files.length > 100, "expected a full app/ page inventory, got " + files.length);

  const allow = new Set(PUBLIC_LIVE_GATE_ALLOWLIST);
  for (let i = 0; i < PUBLIC_LIVE_GATE_ALLOWLIST.length; i++) {
    const rel = PUBLIC_LIVE_GATE_ALLOWLIST[i];
    const src = readFileSync(join(root, rel), "utf8");
    assert.equal(allow.has(rel), true);
    assert.doesNotMatch(src, LIVE_GATE_CALL_RE, rel + " is public and must stay ungated");
  }

  const srcCache: Record<string, string | null> = {};
  function readRel(rel: string) {
    if (!Object.prototype.hasOwnProperty.call(srcCache, rel)) {
      try {
        srcCache[rel] = readFileSync(join(root, rel), "utf8");
      } catch {
        srcCache[rel] = null;
      }
    }
    return srcCache[rel];
  }

  function hasLiveGate(rel: string) {
    const src = readRel(rel);
    return !!(src && LIVE_GATE_CALL_RE.test(src));
  }

  function pageIsCovered(rel: string) {
    if (hasLiveGate(rel)) return true;
    const layouts = ancestorLayoutRels(rel);
    for (let i = 0; i < layouts.length; i++) {
      if (layouts[i] === "app/layout.tsx") continue;
      if (hasLiveGate(layouts[i])) return true;
    }
    return false;
  }

  const uncovered: string[] = [];
  const pages: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const rel = files[i];
    if (!rel.endsWith("/page.tsx") && rel !== "app/page.tsx") continue;
    pages.push(rel);
    if (allow.has(rel)) continue;
    if (!pageIsCovered(rel)) uncovered.push(rel);
  }
  assert.equal(
    uncovered.length,
    0,
    "authenticated pages missing the live gate: " + uncovered.join(", ")
  );
  assert.ok(pages.indexOf("app/invoice-dash/overview/page.tsx") >= 0);
  assert.ok(pageIsCovered("app/invoice-dash/overview/page.tsx"));
  assert.ok(pageIsCovered("app/page.tsx"));
  assert.equal(pageIsCovered("app/login/page.tsx") || allow.has("app/login/page.tsx"), true);
});
