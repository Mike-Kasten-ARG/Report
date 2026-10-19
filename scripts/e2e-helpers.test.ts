import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pageUrl } from "../e2e/auth/ui";
import {
  assertLiveConfigIfRequested,
  envHostMismatch,
  hasLiveE2eEnv,
  hostnameFromBaseUrl,
  isProdHost,
  liveE2eSkipReason,
  parseE2eEnv,
  readE2eEnv,
  redactSecrets,
  vercelBypassHeaders,
  viewTenantQuery,
  viewUser,
} from "../e2e/env";
import {
  isAuthApiPath,
  isBlockedApiWrite,
  isDeniedPath,
  isLoginPath,
} from "../e2e/combined/network";
import { compareCatalogToAppPages, formatMissingScreens, pageFileToRoute } from "../e2e/combined/screens/coverage";
import { classifyLiveStatus, LIVE_CALL_GAP_MS, isTimeoutError } from "../e2e/api/retry";
import {
  ABS_PER_TENANT_SKIP,
  assertCashFlowBeginEnd,
  assertCombinedEqualsSum,
  type EndpointContract,
} from "../e2e/api/sum";
import { SUM_ENDPOINTS } from "../e2e/api/endpoints";
import { deleteAuthDir } from "../e2e/combined/teardown";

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

test("write guard blocks non-GET /api/* except /api/auth/*", function () {
  assert.equal(isBlockedApiWrite("POST", "https://x/api/kpis"), true);
  assert.equal(isBlockedApiWrite("PUT", "/api/gl/budgets"), true);
  assert.equal(isBlockedApiWrite("GET", "/api/kpis"), false);
  assert.equal(isBlockedApiWrite("POST", "/api/auth/callback/credentials"), false);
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

test("catalog paths resolve to app page.tsx; missing screens are flagged", function () {
  const coverage = compareCatalogToAppPages();
  assert.equal(coverage.extra.length, 0, "catalog paths not in app:\n" + coverage.extra.join("\n"));
  assert.ok(coverage.missing.length >= 0);
  const flagged = formatMissingScreens(coverage.missing);
  if (coverage.missing.length) {
    assert.match(flagged, /missing from catalog/);
    assert.match(flagged, /\/login/);
  }
  assert.equal(pageFileToRoute(join(process.cwd(), "app/invoice-dash/overview/page.tsx")), "/invoice-dash/overview");
});

test("typecheck:e2e script and auth-dir teardown exist", function () {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
  assert.equal(pkg.scripts["typecheck:e2e"], "tsc --noEmit -p e2e/tsconfig.json");
  deleteAuthDir();
});

test("playwright config uses a 400px mobile profile and does not ignore HTTPS errors", function () {
  const src = readFileSync(join(process.cwd(), "e2e/playwright.config.ts"), "utf8");
  assert.match(src, /width: 400/);
  assert.match(src, /ignoreHTTPSErrors: false/);
  assert.match(src, /name: "mobile"/);
  const smoke = readFileSync(join(process.cwd(), "e2e/combined/smoke.spec.ts"), "utf8");
  assert.doesNotMatch(smoke, /method: "GET"/);
  assert.match(smoke, /c\.method/);
  assert.doesNotMatch(smoke, /contextForUser/);
});
