import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetRequestSalesmanScopeForTests } from "./salesmanRequestScope";
import {
  BRIEFING_INTERNAL_SECRET_MISSING,
  INTERNAL_BRIEF_COMPANY_TAG_HEADER,
  INTERNAL_BRIEF_SECRET_HEADER,
  headersWithoutInternalBriefSecret,
  internalBriefRequest,
  isInternalBriefHost,
  isInternalBriefRequest,
  requireApiTenant,
  requireBriefingInternalSecret,
  resolveCompanyTag,
  setSessionAuthForTests,
} from "./sessionTenant";
import { composeMorningBrief } from "../briefing/compose";

const SECRET = "briefing-internal-test-secret-32bytes!!";
const FORGED_TAG = "forged-tenant";

async function withBriefSecret<T>(value: string | undefined, fn: () => T | Promise<T>): Promise<T> {
  const prev = process.env.BRIEFING_INTERNAL_SECRET;
  if (value === undefined) delete process.env.BRIEFING_INTERNAL_SECRET;
  else process.env.BRIEFING_INTERNAL_SECRET = value;
  try {
    return await fn();
  } finally {
    if (prev === undefined) delete process.env.BRIEFING_INTERNAL_SECRET;
    else process.env.BRIEFING_INTERNAL_SECRET = prev;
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

test("forged briefing.internal + company-tag without secret falls to session auth (401)", async function () {
  resetRequestSalesmanScopeForTests();
  await unauth();
  try {
    await withBriefSecret(SECRET, async function () {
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
    await withBriefSecret(SECRET, async function () {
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
      const lengthMismatch = briefReq({
        [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
        [INTERNAL_BRIEF_SECRET_HEADER]: "short",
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

test("correct briefing.internal secret applies company-tag override", async function () {
  resetRequestSalesmanScopeForTests();
  await unauth();
  try {
    await withBriefSecret(SECRET, async function () {
      const request = briefReq({
        [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
        [INTERNAL_BRIEF_SECRET_HEADER]: SECRET,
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

      const built = internalBriefRequest(new Request("http://local.test/brief"), "/api/kpis", "yb");
      assert.equal(new URL(built.url).hostname, "briefing.internal");
      assert.equal(built.headers.get(INTERNAL_BRIEF_SECRET_HEADER), SECRET);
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

test("unset BRIEFING_INTERNAL_SECRET fails closed and briefing callers surface the error", async function () {
  resetRequestSalesmanScopeForTests();
  await unauth();
  try {
    await withBriefSecret(undefined, async function () {
      const request = briefReq({
        [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
        [INTERNAL_BRIEF_SECRET_HEADER]: "any-header-value",
      });
      assert.equal(isInternalBriefRequest(request), false);
      const scoped = await requireApiTenant(request);
      assert.equal(scoped.ok, false);
      if (!scoped.ok) {
        assert.equal(scoped.response.status, 401);
      }

      await withBriefSecret("", async function () {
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
          return err instanceof Error && err.message === BRIEFING_INTERNAL_SECRET_MISSING;
        }
      );
      assert.throws(
        function () {
          internalBriefRequest(new Request("http://local.test/"), "/api/executive-overview", FORGED_TAG);
        },
        function (err: unknown) {
          return err instanceof Error && err.message === BRIEFING_INTERNAL_SECRET_MISSING;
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
          return err instanceof Error && err.message === BRIEFING_INTERNAL_SECRET_MISSING;
        }
      );
    });
  } finally {
    setSessionAuthForTests(null);
    resetRequestSalesmanScopeForTests();
  }
});

test("forwarded client headers cannot smuggle x-mcubed-internal-secret", async function () {
  const incoming = new Headers({
    cookie: "session=abc",
    [INTERNAL_BRIEF_SECRET_HEADER]: SECRET,
    [INTERNAL_BRIEF_COMPANY_TAG_HEADER]: FORGED_TAG,
    "x-mcubed-internal-secret": SECRET,
  });
  const stripped = headersWithoutInternalBriefSecret(incoming);
  assert.equal(stripped.get(INTERNAL_BRIEF_SECRET_HEADER), null);
  assert.equal(stripped.get("X-MCubed-Internal-Secret"), null);
  assert.equal(stripped.get(INTERNAL_BRIEF_COMPANY_TAG_HEADER), FORGED_TAG);
  assert.equal(incoming.get(INTERNAL_BRIEF_SECRET_HEADER), SECRET);

  const ask = source("app/lib/askTools.ts");
  assert.match(ask, /headersWithoutInternalBriefSecret\(ctx\.request\.headers\)/);
  const resolve = source("app/lib/reports/resolve.ts");
  assert.match(resolve, /headersWithoutInternalBriefSecret\(ctx\.request\.headers\)/);
  const predict = source("app/lib/predictive/purchasing.ts");
  assert.match(predict, /headersWithoutInternalBriefSecret\(ctx\.request\.headers\)/);
  const mom = source("app/lib/mom/capture.ts");
  assert.match(mom, /headersWithoutInternalBriefSecret\(request\.headers\)/);
  const assemble = source("app/lib/mikes360/assemble.ts");
  assert.match(assemble, /headersWithoutInternalBriefSecret\(request\.headers\)/);
  const vendor = source("app/lib/mikes360/vendor360.ts");
  assert.match(vendor, /headersWithoutInternalBriefSecret\(request\.headers\)/);

  await withBriefSecret(SECRET, function () {
    const client = new Request("http://local.test/api/ask", {
      headers: { [INTERNAL_BRIEF_SECRET_HEADER]: "client-smuggled-secret" },
    });
    const built = internalBriefRequest(client, "/api/ask", "yb");
    assert.equal(built.headers.get(INTERNAL_BRIEF_SECRET_HEADER), SECRET);
    assert.notEqual(built.headers.get(INTERNAL_BRIEF_SECRET_HEADER), "client-smuggled-secret");
  });
});
