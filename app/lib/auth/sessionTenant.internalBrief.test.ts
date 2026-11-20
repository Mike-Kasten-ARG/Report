import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetRequestSalesmanScopeForTests } from "./salesmanRequestScope";
import {
  COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR,
  INTERNAL_BRIEF_COMPANY_TAG_HEADER,
  INTERNAL_BRIEF_NOT_CONFIGURED,
  INTERNAL_BRIEF_SECRET_HEADER,
  INTERNAL_BRIEF_SECRET_INFO,
  headersWithoutInternalBriefSecret,
  internalBriefRequest,
  internalBriefSecret,
  isInternalBriefHost,
  isInternalBriefRequest,
  requireApiTenant,
  requireBriefingInternalSecret,
  resolveCompanyTag,
  setSessionAuthForTests,
} from "./sessionTenant";
import { composeMorningBrief } from "../briefing/compose";

const CRON = "cron-secret-for-internal-brief-tests";
const FORGED_TAG = "forged-tenant";

function derivedFrom(cron: string) {
  return createHmac("sha256", cron).update(INTERNAL_BRIEF_SECRET_INFO, "utf8").digest("hex");
}

async function withCron<T>(value: string | undefined, fn: () => T | Promise<T>): Promise<T> {
  const prev = process.env.CRON_SECRET;
  if (value === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = value;
  try {
    return await fn();
  } finally {
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  }
}

function briefReq(headers?: Record<string, string>) {
  return new Request("http://briefing.internal/api/executive-overview", {
    headers: headers || {},
  });
}

async function unauth() {
  setSessionAuthForTests(async function () {
    return null;
  });
}

function source(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function assertNoSecretLeak(rel: string) {
  const src = source(rel);
  assert.doesNotMatch(src, /console\.(?:log|info|warn|error)\([^;]*internalBriefSecret/, rel);
  assert.doesNotMatch(src, /console\.(?:log|info|warn|error)\([^;]*INTERNAL_BRIEF_SECRET/, rel);
  assert.doesNotMatch(src, /console\.(?:log|info|warn|error)\([^;]*CRON_SECRET/, rel);
  assert.doesNotMatch(src, /json\([^;]*internalBriefSecret\(/, rel);
  assert.doesNotMatch(src, /BRIEFING_INTERNAL_SECRET/, rel);
}

test("internalBriefSecret is HMAC-SHA256(CRON_SECRET) hex and never equals CRON_SECRET", async function () {
  await withCron(CRON, function () {
    const derived = internalBriefSecret();
    assert.equal(derived, derivedFrom(CRON));
    assert.notEqual(derived, CRON);
    assert.equal(typeof derived, "string");
    assert.equal(derived && derived.length, 64);
  });
  await withCron(undefined, function () {
    assert.equal(internalBriefSecret(), null);
  });
  await withCron("", function () {
    assert.equal(internalBriefSecret(), null);
  });
  await withCron("   ", function () {
    assert.equal(internalBriefSecret(), null);
  });
});

test("forged briefing.internal + company-tag without secret falls to session auth (401)", async function () {
  resetRequestSalesmanScopeForTests();
  await unauth();
  try {
    await withCron(CRON, async function () {
      const request = briefReq({ [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG });
      assert.equal(isInternalBriefHost(request), true);
      assert.equal(isInternalBriefRequest(request), false);
      const scoped = await requireApiTenant(request);
      assert.equal(scoped.ok, false);
      if (!scoped.ok) {
        assert.equal(scoped.response.status, 401);
        const body = await scoped.response.json();
        assert.equal(body.error, "Unauthorized");
      }
      await assert.rejects(
        function () {
          return resolveCompanyTag(request);
        },
        function (err: unknown) {
          return err instanceof Error && /Unauthorized/.test(err.message);
        }
      );
    });
  } finally {
    setSessionAuthForTests(null);
    resetRequestSalesmanScopeForTests();
  }
});

test("wrong briefing.internal secret is rejected (no tenant override)", async function () {
  resetRequestSalesmanScopeForTests();
  await unauth();
  try {
    await withCron(CRON, async function () {
      const request = briefReq({
        [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
        [INTERNAL_BRIEF_SECRET_HEADER]: "wrong-secret",
      });
      assert.equal(isInternalBriefRequest(request), false);
      const scoped = await requireApiTenant(request);
      assert.equal(scoped.ok, false);
      if (!scoped.ok) {
        assert.equal(scoped.response.status, 401);
      }

      const rawCron = briefReq({
        [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
        [INTERNAL_BRIEF_SECRET_HEADER]: CRON,
      });
      assert.equal(isInternalBriefRequest(rawCron), false);
      const scopedRaw = await requireApiTenant(rawCron);
      assert.equal(scopedRaw.ok, false);
      if (!scopedRaw.ok) {
        assert.equal(scopedRaw.response.status, 401);
      }

      const lengthMismatch = briefReq({
        [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
        [INTERNAL_BRIEF_SECRET_HEADER]: "short",
      });
      assert.doesNotThrow(function () {
        isInternalBriefRequest(lengthMismatch);
      });
      assert.equal(isInternalBriefRequest(lengthMismatch), false);
      const scopedLen = await requireApiTenant(lengthMismatch);
      assert.equal(scopedLen.ok, false);
    });
  } finally {
    setSessionAuthForTests(null);
    resetRequestSalesmanScopeForTests();
  }
});

test("correct derived briefing.internal secret applies company-tag override", async function () {
  resetRequestSalesmanScopeForTests();
  await unauth();
  try {
    await withCron(CRON, async function () {
      const derived = derivedFrom(CRON);
      const request = briefReq({
        [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
        [INTERNAL_BRIEF_SECRET_HEADER]: derived,
        "x-mcubed-salesman-scope": JSON.stringify(COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR),
      });
      assert.equal(isInternalBriefRequest(request), true);
      const scoped = await requireApiTenant(request);
      assert.equal(scoped.ok, true);
      if (scoped.ok) {
        assert.equal(scoped.companyTag, FORGED_TAG);
        assert.equal(scoped.tenant, null);
        assert.equal(scoped.salesmanScope.mode, "unrestricted");
      }
      assert.equal(await resolveCompanyTag(request), FORGED_TAG);

      const built = internalBriefRequest(
        new Request("http://local.test/brief"),
        "/api/kpis",
        "yb",
        COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR
      );
      assert.equal(new URL(built.url).hostname, "briefing.internal");
      assert.equal(built.headers.get(INTERNAL_BRIEF_SECRET_HEADER), derived);
      assert.notEqual(built.headers.get(INTERNAL_BRIEF_SECRET_HEADER), CRON);
      assert.equal(built.headers.get(INTERNAL_BRIEF_COMPANY_TAG_HEADER), "yb");
      const scopedBuilt = await requireApiTenant(built);
      assert.equal(scopedBuilt.ok, true);
      if (scopedBuilt.ok) {
        assert.equal(scopedBuilt.companyTag, "yb");
        assert.equal(scopedBuilt.tenant, null);
        assert.equal(scopedBuilt.salesmanScope.mode, "unrestricted");
      }
    });
  } finally {
    setSessionAuthForTests(null);
    resetRequestSalesmanScopeForTests();
  }
});

test("unset CRON_SECRET fails closed and briefing callers surface the error", async function () {
  resetRequestSalesmanScopeForTests();
  await unauth();
  try {
    await withCron(undefined, async function () {
      const request = briefReq({
        [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
        [INTERNAL_BRIEF_SECRET_HEADER]: "any-header-value",
      });
      assert.equal(isInternalBriefHost(request), true);
      assert.equal(isInternalBriefRequest(request), false);
      const scoped = await requireApiTenant(request);
      assert.equal(scoped.ok, false);
      if (!scoped.ok) {
        assert.equal(scoped.response.status, 401);
      }

      await withCron("", async function () {
        const emptyEnv = briefReq({
          [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
          [INTERNAL_BRIEF_SECRET_HEADER]: "any-header-value",
        });
        assert.equal(isInternalBriefRequest(emptyEnv), false);
        const emptyScoped = await requireApiTenant(emptyEnv);
        assert.equal(emptyScoped.ok, false);
      });

      assert.throws(
        function () {
          requireBriefingInternalSecret();
        },
        function (err: unknown) {
          return err instanceof Error && err.message === INTERNAL_BRIEF_NOT_CONFIGURED;
        }
      );
      assert.throws(
        function () {
          internalBriefRequest(new Request("http://local.test/"), "/api/executive-overview", FORGED_TAG, COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR);
        },
        function (err: unknown) {
          return err instanceof Error && err.message === INTERNAL_BRIEF_NOT_CONFIGURED;
        }
      );
      await assert.rejects(
        function () {
          return composeMorningBrief({
            request: new Request("http://local.test/"),
            selectedScorecardIds: [],
            companyTag: FORGED_TAG,
          });
        },
        function (err: unknown) {
          return err instanceof Error && err.message === INTERNAL_BRIEF_NOT_CONFIGURED;
        }
      );
    });
  } finally {
    setSessionAuthForTests(null);
    resetRequestSalesmanScopeForTests();
  }
});

test("forwarded client headers cannot smuggle x-mcubed-internal-secret", async function () {
  const derived = await withCron(CRON, function () {
    return internalBriefSecret();
  });
  const incoming = new Headers({
    cookie: "session=abc",
    [INTERNAL_BRIEF_SECRET_HEADER]: derived || "smuggled",
    [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
    "x-mcubed-internal-secret": derived || "smuggled",
  });
  const stripped = headersWithoutInternalBriefSecret(incoming);
  assert.equal(stripped.get(INTERNAL_BRIEF_SECRET_HEADER), null);
  assert.equal(stripped.get("X-MCubed-Internal-Secret"), null);
  assert.equal(stripped.get(INTERNAL_BRIEF_COMPANY_TAG_HEADER), FORGED_TAG);
  assert.equal(incoming.get(INTERNAL_BRIEF_SECRET_HEADER), derived);

  const nested = source("app/lib/auth/sessionTenant.ts");
  assert.match(nested, /headersWithoutInternalBriefSecret\(request\.headers\)/);
  assert.match(source("app/lib/askTools.ts"), /nestedInternalBriefRequest\(ctx\.request, pathWithQs, ctx\.companyTag, nestedActor\(ctx\)\)/);
  assert.match(source("app/lib/reports/resolve.ts"), /nestedInternalBriefRequest\(ctx\.request, overviewPath, ctx\.companyTag, actor\)/);
  assert.match(source("app/lib/predictive/purchasing.ts"), /headersWithoutInternalBriefSecret\(ctx\.request\.headers\)/);
  assert.match(source("app/lib/mom/capture.ts"), /headersWithoutInternalBriefSecret\(request\.headers\)/);
  assert.match(source("app/lib/mikes360/assemble.ts"), /headersWithoutInternalBriefSecret\(request\.headers\)/);
  assert.match(source("app/lib/mikes360/vendor360.ts"), /headersWithoutInternalBriefSecret\(request\.headers\)/);

  await withCron(CRON, function () {
    const client = new Request("http://local.test/api/ask", {
      headers: { [INTERNAL_BRIEF_SECRET_HEADER]: "client-smuggled-secret" },
    });
    const built = internalBriefRequest(client, "/api/ask", "yb", COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR);
    assert.equal(built.headers.get(INTERNAL_BRIEF_SECRET_HEADER), derivedFrom(CRON));
    assert.notEqual(built.headers.get(INTERNAL_BRIEF_SECRET_HEADER), "client-smuggled-secret");
    assert.notEqual(built.headers.get(INTERNAL_BRIEF_SECRET_HEADER), CRON);
  });
});

test("leak lint: internal brief secret is never logged or returned", function () {
  const files = [
    "app/lib/auth/sessionTenant.ts",
    "app/lib/briefing/compose.ts",
    "app/api/cron/morning-brief/route.ts",
    "app/api/cron/ask-schedules/route.ts",
    "app/api/cron/report-mail/route.ts",
    "app/api/cron/mom-snapshots/route.ts",
    "app/api/briefing/test/route.ts",
    "app/api/executive-overview/pdf/route.ts",
    "app/api/ask/schedules/[id]/send-test/route.ts",
    "app/api/reports/[id]/send-test/route.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    assertNoSecretLeak(files[i]);
  }
});
