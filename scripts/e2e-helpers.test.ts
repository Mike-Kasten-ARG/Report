import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pageUrl, stripSecretCookies } from "../e2e/auth/ui";
import {
  CookieJar,
  SETUP_LOGIN_STEPS,
  assertSameOriginHop,
  headersForSameOrigin,
  isNonGetPageRequest,
  playwrightCookiesFromJar,
  setupLoginNeedsNonGetPageRequest,
} from "../e2e/auth/api";
import {
  BYPASS_COOKIE_NAME,
  VERCEL_PREVIEW_JWT_COOKIE,
  assertLiveConfigIfRequested,
  browserContextDefaults,
  envHostMismatch,
  hasLiveE2eEnv,
  hostnameFromBaseUrl,
  isAllowedScreenshotDir,
  isProdHost,
  isSameOrigin,
  liveE2eSkipReason,
  parseE2eEnv,
  readE2eEnv,
  readScreenshotDir,
  readViews,
  redactSecrets,
  vercelBypassHeaders,
  viewTenantQuery,
  viewUser,
} from "../e2e/env";
import {
  headersForRoutedRequest,
  isAuthApiPath,
  isBlockedAppWrite,
  isDeniedPath,
  isLoginPath,
  looksLikeGlLock,
} from "../e2e/combined/network";
import {
  compareCatalogToAppPages,
  defaultUnlistedScreen,
  formatUnlistedWarning,
  isListedRoute,
  pageFileToRoute,
} from "../e2e/combined/screens/coverage";
import { pendingNoticesBlockExit, emptySummary, summaryBasename } from "../e2e/combined/summary";
import { classifyLiveStatus, LIVE_CALL_GAP_MS, fetchWithRetry, isTimeoutError } from "../e2e/api/retry";
import {
  ABS_PER_TENANT_SKIP,
  NOT_SUMMABLE_TOP12,
  assertCashFlowBeginEnd,
  assertCombinedEqualsSum,
  type EndpointContract,
} from "../e2e/api/sum";
import { SUM_ENDPOINTS, isGlSumPath, sumEndpointsForUser } from "../e2e/api/endpoints";

function withEnv(vars: Record<string, string | undefined>, fn: () => void): void {
  const keys = Object.keys(vars);
  const prev: Record<string, string | undefined> = {};
  for (let i = 0; i < keys.length; i++) {
    prev[keys[i]] = process.env[keys[i]];
    if (vars[keys[i]] === undefined) delete process.env[keys[i]];
    else process.env[keys[i]] = vars[keys[i]];
  }
  try {
    fn();
  } finally {
    for (let i = 0; i < keys.length; i++) {
      if (prev[keys[i]] === undefined) delete process.env[keys[i]];
      else process.env[keys[i]] = prev[keys[i]];
    }
  }
}

test("E2E_ENV must be set explicitly to prev or prod", function () {
  withEnv({ E2E_ENV: undefined }, function () {
    assert.equal(parseE2eEnv(""), null);
    assert.throws(function () {
      readE2eEnv();
    }, /E2E_ENV must be set explicitly/);
  });
  withEnv({ E2E_ENV: "prev" }, function () {
    assert.equal(readE2eEnv(), "prev");
  });
  withEnv({ E2E_ENV: "prod" }, function () {
    assert.equal(readE2eEnv(), "prod");
  });
});

test("askmike.tools requires E2E_ENV=prod; any other host must not be prod", function () {
  assert.equal(isProdHost("askmike.tools"), true);
  assert.equal(hostnameFromBaseUrl("https://askmike.tools/"), "askmike.tools");
  assert.match(envHostMismatch("https://askmike.tools", "prev"), /requires E2E_ENV=prod/);
  assert.equal(envHostMismatch("https://askmike.tools", "prod"), "");
  assert.match(envHostMismatch("https://preview.vercel.app", "prod"), /must not use E2E_ENV=prod/);
  assert.equal(envHostMismatch("https://preview.vercel.app", "prev"), "");
});

test("hasLiveE2eEnv is false without E2E_LIVE=1 even if URL and creds are set", function () {
  withEnv(
    {
      E2E_LIVE: undefined,
      E2E_BASE_URL: "https://preview.vercel.app",
      E2E_ENV: "prev",
      E2E_USER_MT_CPG_BF_USERNAME: "u",
      E2E_USER_MT_CPG_BF_PASSWORD: "p",
    },
    function () {
      assert.equal(hasLiveE2eEnv(), false);
      assert.match(liveE2eSkipReason(), /E2E_LIVE/);
    }
  );
});

test("live prod refuses without E2E_ALLOW_PROD_READ=1", function () {
  withEnv(
    {
      E2E_LIVE: "1",
      E2E_BASE_URL: "https://askmike.tools",
      E2E_ENV: "prod",
      E2E_ALLOW_PROD_READ: undefined,
      E2E_USER_MT_CPG_BF_USERNAME: "u",
      E2E_USER_MT_CPG_BF_PASSWORD: "p",
    },
    function () {
      assert.equal(hasLiveE2eEnv(), false);
      assert.throws(function () {
        assertLiveConfigIfRequested();
      }, /E2E_ALLOW_PROD_READ/);
    }
  );
});

test("host / E2E_ENV disagreement refuses to start when E2E_LIVE=1", function () {
  withEnv(
    {
      E2E_LIVE: "1",
      E2E_BASE_URL: "https://askmike.tools",
      E2E_ENV: "prev",
      E2E_USER_MT_CPG_BF_USERNAME: "u",
      E2E_USER_MT_CPG_BF_PASSWORD: "p",
    },
    function () {
      assert.throws(function () {
        assertLiveConfigIfRequested();
      }, /refuse to start/);
    }
  );
});

test("st-cpg is a real single-tenant user view", function () {
  assert.equal(viewUser("st-cpg"), "st_cpg");
  assert.equal(viewTenantQuery("st-cpg"), "");
  assert.equal(viewTenantQuery("combined"), "all");
  assert.equal(viewTenantQuery("single-cpg"), "cpg");
});

test("pageUrl sends tenant=all explicitly for combined", function () {
  assert.equal(pageUrl("/invoice-dash/overview", "all"), "/invoice-dash/overview?tenant=all");
  assert.equal(pageUrl("/x?foo=1", "all"), "/x?foo=1&tenant=all");
  assert.equal(pageUrl("/x", ""), "/x");
});

test("write guard blocks every non-GET/HEAD to the app origin except /api/auth/*", function () {
  const origin = "https://preview.vercel.app";
  assert.equal(isBlockedAppWrite("POST", origin + "/invoice-dash/overview", origin), true);
  assert.equal(isBlockedAppWrite("POST", origin + "/api/kpis", origin), true);
  assert.equal(isBlockedAppWrite("HEAD", origin + "/invoice-dash/overview", origin), false);
  assert.equal(isBlockedAppWrite("GET", origin + "/api/kpis", origin), false);
  assert.equal(isBlockedAppWrite("POST", origin + "/api/auth/callback/credentials", origin), false);
  assert.equal(isBlockedAppWrite("POST", "https://third.example/track", origin), false);
  assert.equal(isAuthApiPath("/api/auth/session"), true);
  assert.equal(isAuthApiPath("/api/kpis"), false);
});

test("denied paths: /login /no-access /forbidden", function () {
  assert.equal(isLoginPath("/login"), true);
  assert.equal(isDeniedPath("/login"), true);
  assert.equal(isDeniedPath("/no-access"), true);
  assert.equal(isDeniedPath("/forbidden"), true);
  assert.equal(isDeniedPath("/invoice-dash/overview"), false);
});

test("vercel bypass headers exist when secret is set and are redacted", function () {
  withEnv({ VERCEL_AUTOMATION_BYPASS_SECRET: "bypass-secret-value" }, function () {
    const headers = vercelBypassHeaders();
    assert.equal(headers["x-vercel-protection-bypass"], "bypass-secret-value");
    assert.equal(headers["x-vercel-set-bypass-cookie"], "true");
    const logged = redactSecrets("cookie=bypass-secret-value");
    assert.equal(logged.indexOf("bypass-secret-value") < 0, true);
    assert.match(logged, /\[redacted\]/);
  });
});

test("live sum gap is at least 2s; 5xx retries; 429 stops", function () {
  assert.ok(LIVE_CALL_GAP_MS >= 2000);
  assert.equal(classifyLiveStatus(200), "ok");
  assert.equal(classifyLiveStatus(503), "retry");
  assert.equal(classifyLiveStatus(429), "stop");
  assert.equal(isTimeoutError({ name: "TimeoutError", message: "timeout" }), true);
});

test("MoM / array sum unions row keys so a missing combined row fails", function () {
  const cpg = { monthlyRevenue: [{ month: "2026-01", revenue: 10, invoices: 1 }, { month: "2026-02", revenue: 4, invoices: 1 }] };
  const bf = { monthlyRevenue: [{ month: "2026-01", revenue: 5, invoices: 1 }] };
  const missingFeb = { monthlyRevenue: [{ month: "2026-01", revenue: 15, invoices: 2 }] };
  const contract: EndpointContract = {
    path: "/api/kpis",
    fields: [],
    arrays: [{ path: "monthlyRevenue", groupBy: "month", additive: ["revenue", "invoices"] }],
  };
  const bad = assertCombinedEqualsSum(missingFeb, [cpg, bf], contract);
  assert.equal(bad.ok, false);
  const paths = bad.mismatches.map(function (m) {
    return m.path;
  }).join(" ");
  assert.match(paths, /2026-02/);
});

test("AR Paid abs-per-tenant skips the presented abs sum (4361.41 vs 4461.10)", function () {
  const cpg = { kpis: { invoices: 1, paid: 1, discount: 0 }, adjustments: [{ label: "01", value: 4461.1 }] };
  const bf = { kpis: { invoices: 1, paid: 1, discount: 0 }, adjustments: [{ label: "01", value: 100.11 }] };
  const combined = { kpis: { invoices: 2, paid: 2, discount: 0 }, adjustments: [{ label: "01", value: 4361.41 }] };
  const paid = SUM_ENDPOINTS.filter(function (e) {
    return e.path === "/api/ar/paid";
  })[0];
  const result = assertCombinedEqualsSum(combined, [cpg, bf], paid);
  assert.equal(result.ok, true, result.mismatches.map(function (m) { return m.path; }).join(","));
  assert.ok(result.skips.length >= 1);
  assert.match(result.skips[0].comment, new RegExp(ABS_PER_TENANT_SKIP));
});

test("abs-per-tenant uses signed parts when the API exposes them", function () {
  const cpg = { adjustments: [{ label: "01", value: 100.11, signed: -100.11 }] };
  const bf = { adjustments: [{ label: "01", value: 4461.52, signed: 4461.52 }] };
  const combined = { adjustments: [{ label: "01", value: 4361.41 }] };
  const contract: EndpointContract = {
    path: "/api/ar/paid",
    fields: [],
    arrays: [{ path: "adjustments", groupBy: "label", additive: ["value"], op: "abs-per-tenant", signedField: "signed" }],
  };
  const result = assertCombinedEqualsSum(combined, [cpg, bf], contract);
  assert.equal(result.ok, true, JSON.stringify(result.mismatches));
  assert.equal(result.skips.length, 0);
});

test("combined cash flow fails when begin/end cash are $0 and singles are not", function () {
  const cpg = { beginCash: 100, endCash: 80 };
  const bf = { beginCash: 50, endCash: 40 };
  const collapsed = { beginCash: 0, endCash: 0 };
  const mismatches = assertCashFlowBeginEnd(collapsed, [cpg, bf]);
  assert.ok(mismatches.length >= 1);
  const ok = assertCashFlowBeginEnd({ beginCash: 150, endCash: 120 }, [cpg, bf]);
  assert.equal(ok.length, 0);
});

test("catalog extras fail; unlisted pages default in and do not fail npm test", function () {
  const coverage = compareCatalogToAppPages();
  assert.equal(coverage.extra.length, 0, "catalog paths not in app:\n" + coverage.extra.join("\n"));
  assert.equal(isListedRoute("/open-order-dash/backorders"), true);
  assert.equal(isListedRoute("/invoice-dash/overview"), true);
  assert.equal(isListedRoute("/what-if/open-orders/orders"), true);
  assert.equal(isListedRoute("/what-if/invoice/voided"), true);
  const fallback = defaultUnlistedScreen("/brand-new-dash/page");
  assert.equal(fallback.smoke, false);
  assert.equal(fallback.batch, "later");
  if (coverage.uncovered.length) {
    console.warn(formatUnlistedWarning(coverage.uncovered));
  }
  assert.equal(pageFileToRoute(join(process.cwd(), "app/invoice-dash/overview/page.tsx")), "/invoice-dash/overview");
});

test("default views include st-cpg to match .env.example", function () {
  withEnv({ E2E_VIEWS: undefined }, function () {
    const views = readViews();
    assert.ok(views.indexOf("st-cpg") >= 0);
    assert.ok(views.indexOf("combined") >= 0);
    assert.ok(views.indexOf("single-cpg") >= 0);
    assert.ok(views.indexOf("rep") >= 0);
  });
  const example = readFileSync(join(process.cwd(), ".env.example"), "utf8");
  assert.match(example, /E2E_VIEWS=combined,single-cpg,st-cpg,rep/);
});

test("AP paid paidTotal is not summable across tenants", function () {
  const paid = SUM_ENDPOINTS.filter(function (e) {
    return e.path === "/api/ap/paid";
  })[0];
  assert.ok(paid);
  const field = paid.fields.filter(function (f) {
    return f.path === "paidTotal";
  })[0];
  assert.ok(field);
  assert.equal(field.skipSum, true);
  assert.match(field.skipReason || "", new RegExp(NOT_SUMMABLE_TOP12));
  const result = assertCombinedEqualsSum(
    { kpis: { payments: 3, paid: 12, discount: 1 }, paidTotal: 99 },
    [
      { kpis: { payments: 1, paid: 4, discount: 0 }, paidTotal: 4 },
      { kpis: { payments: 2, paid: 8, discount: 1 }, paidTotal: 8 },
    ],
    paid
  );
  assert.equal(result.ok, true, result.mismatches.map(function (m) { return m.path; }).join(","));
  assert.ok(
    result.skips.some(function (s) {
      return s.path === "paidTotal";
    })
  );
});

test("combined-sum includes a sales_code rep-locked pass without GL", function () {
  const live = readFileSync(join(process.cwd(), "e2e/api/live.ts"), "utf8");
  assert.match(live, /sales_code/);
  assert.match(live, /runLiveSumPasses/);
  const run = readFileSync(join(process.cwd(), "e2e/api/run.ts"), "utf8");
  assert.match(run, /runLiveSumPasses/);
  const mt = sumEndpointsForUser("mt_cpg_bf");
  const rep = sumEndpointsForUser("sales_code");
  assert.ok(mt.some(function (e) { return isGlSumPath(e.path); }));
  assert.equal(
    rep.filter(function (e) {
      return isGlSumPath(e.path);
    }).length,
    0
  );
  assert.ok(rep.some(function (e) { return e.path === "/api/kpis"; }));
});

test("typecheck:e2e script exists; npm test does not delete e2e/.auth", function () {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
  assert.equal(pkg.scripts["typecheck:e2e"], "tsc --noEmit -p e2e/tsconfig.json");
  const runTests = readFileSync(join(process.cwd(), "scripts/run-tests.mjs"), "utf8");
  assert.doesNotMatch(runTests, /e2e\/\.auth/);
  const helpers = readFileSync(join(process.cwd(), "scripts/e2e-helpers.test.ts"), "utf8");
  assert.doesNotMatch(helpers, /deleteAuthDir\(/);
});

test("playwright config uses E2E_VIEWPORTS, a 400px mobile profile, and does not ignore HTTPS errors", function () {
  const src = readFileSync(join(process.cwd(), "e2e/playwright.config.ts"), "utf8");
  assert.match(src, /readViewports/);
  assert.match(src, /browserContextDefaults/);
  assert.equal(browserContextDefaults().ignoreHTTPSErrors, false);
  assert.doesNotMatch(src, /extraHTTPHeaders/);
  const smoke = readFileSync(join(process.cwd(), "e2e/combined/smoke.spec.ts"), "utf8");
  assert.doesNotMatch(smoke, /method: "GET"/);
  assert.match(smoke, /c\.method/);
  assert.doesNotMatch(smoke, /contextForUser/);
  assert.doesNotMatch(smoke, /extraHTTPHeaders/);
  assert.doesNotMatch(smoke, /applyVercelBypass/);
  assert.match(smoke, /browserContextDefaults/);
  const setup = readFileSync(join(process.cwd(), "e2e/combined/auth.setup.ts"), "utf8");
  assert.match(setup, /browserContextDefaults/);
  assert.equal(browserContextDefaults().serviceWorkers, "block");
  const envSrc = readFileSync(join(process.cwd(), "e2e/env.ts"), "utf8");
  assert.match(envSrc, /serviceWorkers: "block"/);
});

test("screenshot dir must be under e2e/artifacts or /workspace/askmike-review", function () {
  assert.equal(isAllowedScreenshotDir(join(process.cwd(), "e2e/artifacts/cc")), true);
  assert.equal(isAllowedScreenshotDir("/workspace/askmike-review/cc"), true);
  assert.equal(isAllowedScreenshotDir("/workspace/askmike-review"), true);
  assert.equal(isAllowedScreenshotDir(join(process.cwd(), "e2e/combined")), false);
  assert.equal(isAllowedScreenshotDir("/workspace/other"), false);
  assert.equal(isAllowedScreenshotDir("/tmp/not-allowed"), false);
  withEnv({ E2E_SCREENSHOT_DIR: "/tmp/not-allowed" }, function () {
    assert.throws(function () {
      readScreenshotDir();
    }, /e2e\/artifacts or \/workspace\/askmike-review/);
  });
});

test("bypass secret is not stored in .auth cookies; same-origin only", function () {
  const stripped = stripSecretCookies([
    { name: BYPASS_COOKIE_NAME, value: "secret" },
    { name: VERCEL_PREVIEW_JWT_COOKIE, value: "preview-jwt" },
    { name: "authjs.session-token", value: "ok" },
  ]);
  assert.equal(stripped.length, 1);
  assert.equal(stripped[0].name, "authjs.session-token");
  assert.equal(isSameOrigin("https://a.example/x", "https://a.example"), true);
  assert.equal(isSameOrigin("https://b.example/x", "https://a.example"), false);
  assert.throws(function () {
    assertSameOriginHop("https://other.example/x", "https://a.example");
  }, /cross-origin/);
  assert.throws(function () {
    headersForSameOrigin("https://other.example/x", "https://a.example");
  }, /cross-origin/);
});

test("setup login path never needs a non-GET page request", function () {
  assert.equal(isNonGetPageRequest("POST", "/login"), true);
  assert.equal(isNonGetPageRequest("POST", "/login?foo=1"), true);
  assert.equal(isNonGetPageRequest("GET", "/login"), false);
  assert.equal(isNonGetPageRequest("POST", "/api/auth/callback/credentials"), false);
  assert.equal(isNonGetPageRequest("GET", "/api/auth/csrf"), false);
  assert.equal(setupLoginNeedsNonGetPageRequest(), false);
  for (let i = 0; i < SETUP_LOGIN_STEPS.length; i++) {
    const step = SETUP_LOGIN_STEPS[i];
    assert.equal(
      isNonGetPageRequest(step.method, step.path),
      false,
      step.method + " " + step.path + " is a non-GET page request"
    );
  }
  const setupSrc = readFileSync(join(process.cwd(), "e2e/combined/auth.setup.ts"), "utf8");
  assert.match(setupSrc, /apiLogin/);
  assert.match(setupSrc, /playwrightCookiesFromJar/);
  assert.match(setupSrc, /addCookies/);
  assert.doesNotMatch(setupSrc, /loginWithCredentials/);
  const loginCall = setupSrc.indexOf("await apiLogin");
  const guardCall = setupSrc.indexOf("await installWriteGuard");
  assert.ok(loginCall >= 0, "setup should call apiLogin");
  assert.ok(guardCall > loginCall, "write guard must be installed after API login");
});

test("injected setup cookies drop bypass and _vercel_jwt", function () {
  const jar = new CookieJar();
  jar.cookies["authjs.session-token"] = {
    name: "authjs.session-token",
    value: "sess",
    raw: "authjs.session-token=sess; HttpOnly; Path=/; SameSite=Lax",
  };
  jar.cookies[BYPASS_COOKIE_NAME] = {
    name: BYPASS_COOKIE_NAME,
    value: "bypass-secret",
    raw: BYPASS_COOKIE_NAME + "=bypass-secret",
  };
  jar.cookies[VERCEL_PREVIEW_JWT_COOKIE] = {
    name: VERCEL_PREVIEW_JWT_COOKIE,
    value: "preview-jwt",
    raw: VERCEL_PREVIEW_JWT_COOKIE + "=preview-jwt",
  };
  const cookies = playwrightCookiesFromJar(jar, "https://preview.vercel.app");
  assert.equal(cookies.length, 1);
  assert.equal(cookies[0].name, "authjs.session-token");
});

test("bypass header is stripped on other-origin redirect hops", function () {
  const origin = "https://preview.vercel.app";
  const bypass = {
    "x-vercel-protection-bypass": "secret",
    "x-vercel-set-bypass-cookie": "true",
  };
  const same = headersForRoutedRequest(origin + "/login", origin, { accept: "text/html" }, bypass);
  assert.ok(same);
  assert.equal(same && same["x-vercel-protection-bypass"], "secret");
  const hop = headersForRoutedRequest(
    "https://other.example/cb",
    origin,
    {
      accept: "text/html",
      "x-vercel-protection-bypass": "secret",
      "x-vercel-set-bypass-cookie": "true",
    },
    bypass
  );
  assert.ok(hop);
  assert.equal(hop && hop["x-vercel-protection-bypass"], undefined);
  assert.equal(hop && hop["x-vercel-set-bypass-cookie"], undefined);
  assert.equal(hop && hop.accept, "text/html");
  const networkSrc = readFileSync(join(process.cwd(), "e2e/combined/network.ts"), "utf8");
  assert.match(networkSrc, /headersForRoutedRequest/);
});

test("smoke summary filenames include the viewport", function () {
  assert.equal(summaryBasename("B14", 1440), "cc-B14-1440-summary");
  assert.equal(summaryBasename("B14", 400), "cc-B14-400-summary");
  const smoke = readFileSync(join(process.cwd(), "e2e/combined/smoke.spec.ts"), "utf8");
  assert.match(smoke, /writeSmokeSummary\(summary, envName, viewport\)/);
  const summarySrc = readFileSync(join(process.cwd(), "e2e/combined/summary.ts"), "utf8");
  assert.match(summarySrc, /cc-" \+ batch \+ "-" \+ viewport \+ "-summary"/);
});

test("EXPECTED-NOTICE is never a pass and fails the run unless E2E_ALLOW_PENDING=1", function () {
  const summary = emptySummary();
  summary["expected-notice"] = 2;
  withEnv({ E2E_ALLOW_PENDING: undefined }, function () {
    assert.equal(pendingNoticesBlockExit(summary), true);
  });
  withEnv({ E2E_ALLOW_PENDING: "1" }, function () {
    assert.equal(pendingNoticesBlockExit(summary), false);
  });
});

test("sales-rep GL lock is asserted, not skipped", function () {
  assert.equal(looksLikeGlLock("ok", "/invoice-dash/overview", []), true);
  assert.equal(
    looksLikeGlLock("Financial statements aren't available for your role.", "/gl-dash/overview", []),
    true
  );
  assert.equal(
    looksLikeGlLock("loaded", "/gl-dash/overview", [{ url: "https://x/api/gl/overview", method: "GET", status: 403, startedDateTime: "" }]),
    true
  );
  assert.equal(looksLikeGlLock("loaded KPIs", "/gl-dash/overview", []), false);
  const smoke = readFileSync(join(process.cwd(), "e2e/combined/smoke.spec.ts"), "utf8");
  assert.match(smoke, /looksLikeGlLock/);
});

test("5xx after retry stops the live sum", async function () {
  let n = 0;
  const got = await fetchWithRetry(
    async function () {
      n += 1;
      return { status: 503, json: {}, url: "https://x/api/kpis" };
    },
    "https://x/api/kpis",
    {}
  );
  assert.equal(n, 2);
  assert.equal(got.status, 503);
  assert.match(String(got.stopped), /after retry/);
});
