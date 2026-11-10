import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  MASTER_NO_TENANT_API_EXEMPTIONS,
  allowsMasterNoTenantApi,
  sessionIsMasterWithoutTenant,
} from "./masterNoTenantApi";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

/** Same pathname middleware uses (query stripped; encoding left as-is). */
function requestPathname(urlPath: string): string {
  return new URL("http://local.test" + urlPath).pathname;
}

function noTenantMasterApiGate(method: string, urlPath: string) {
  const path = requestPathname(urlPath);
  if (allowsMasterNoTenantApi({ isMaster: true, method: method, path: path })) {
    return { allow: true as const };
  }
  if (path.startsWith("/api/")) {
    return { status: 403 as const, error: "Select a tenant" };
  }
  return { redirect: "/login/select-tenant" as const };
}

test("sessionIsMasterWithoutTenant is true only for Master with empty tenantId", function () {
  assert.equal(sessionIsMasterWithoutTenant({ isMaster: true, tenantId: "" }), true);
  assert.equal(sessionIsMasterWithoutTenant({ isMaster: true }), true);
  assert.equal(sessionIsMasterWithoutTenant({ isMaster: true, tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" }), false);
  assert.equal(sessionIsMasterWithoutTenant({ isMaster: false, tenantId: "" }), false);
  assert.equal(sessionIsMasterWithoutTenant({ isMaster: 1, tenantId: "" }), false);
  assert.equal(sessionIsMasterWithoutTenant({ isMaster: "true", tenantId: "" }), false);
  assert.equal(sessionIsMasterWithoutTenant(null), false);
});

test("allowsMasterNoTenantApi is exact-path GET /api/me/email and POST /api/ask/send-to-me", function () {
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "GET", path: "/api/me/email" }),
    true
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "POST", path: "/api/ask/send-to-me" }),
    true
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "GET", path: "/api/me/email/" }),
    true
  );

  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "POST", path: "/api/me/email" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "GET", path: "/api/me" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "GET", path: "/api/me/email/settings" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "GET", path: "/api/ask/send-to-me" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "GET", path: "/api/kpis" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "POST", path: "/api/ask" }),
    false
  );

  assert.equal(
    allowsMasterNoTenantApi({ isMaster: false, method: "GET", path: "/api/me/email" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: false, method: "POST", path: "/api/ask/send-to-me" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: 1, method: "GET", path: "/api/me/email" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: "true", method: "POST", path: "/api/ask/send-to-me" }),
    false
  );
});

test("PATCH /api/me/email is allowed for a no-tenant Master; other methods and path variants stay gated", function () {
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "PATCH", path: "/api/me/email" }),
    true
  );
  assert.deepEqual(noTenantMasterApiGate("PATCH", "/api/me/email"), { allow: true });

  // Trailing slash: same normalize as GET (strip /+$). Allowed, not a prefix match.
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "PATCH", path: "/api/me/email/" }),
    true
  );
  assert.deepEqual(noTenantMasterApiGate("PATCH", "/api/me/email/"), { allow: true });

  // Query string: middleware matches req.nextUrl.pathname, so ?x=1 is allowed.
  assert.equal(requestPathname("/api/me/email?x=1"), "/api/me/email");
  assert.deepEqual(noTenantMasterApiGate("PATCH", "/api/me/email?x=1"), { allow: true });
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "PATCH", path: "/api/me/email?x=1" }),
    false,
    "helper is exact pathname; query is not in the path middleware passes"
  );

  const still403 = [
    { method: "PUT", url: "/api/me/email" },
    { method: "POST", url: "/api/me/email" },
    { method: "DELETE", url: "/api/me/email" },
  ];
  for (let i = 0; i < still403.length; i++) {
    const row = still403[i];
    assert.deepEqual(
      noTenantMasterApiGate(row.method, row.url),
      { status: 403, error: "Select a tenant" },
      row.method + " " + row.url
    );
  }

  const stillGated = [
    { method: "PATCH", url: "/API/me/email" },
    { method: "PATCH", url: "/api/me/%65mail" },
    { method: "PATCH", url: "//api/me/email" },
    { method: "PATCH", url: "/api/me/email/x" },
  ];
  for (let i = 0; i < stillGated.length; i++) {
    const row = stillGated[i];
    const outcome = noTenantMasterApiGate(row.method, row.url);
    const gated =
      (outcome as { status?: number }).status === 403 ||
      (outcome as { redirect?: string }).redirect === "/login/select-tenant";
    assert.equal(gated, true, row.method + " " + row.url + " " + JSON.stringify(outcome));
    assert.equal("allow" in outcome, false, row.method + " " + row.url);
  }

  assert.equal(
    allowsMasterNoTenantApi({ isMaster: false, method: "PATCH", path: "/api/me/email" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: 1, method: "PATCH", path: "/api/me/email" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: "true", method: "PATCH", path: "/api/me/email" }),
    false
  );
});

test("exemption list is locked to GET+PATCH /api/me/email and POST send-to-me; no prefix wildcard", function () {
  assert.equal(MASTER_NO_TENANT_API_EXEMPTIONS.length, 3);
  assert.deepEqual(MASTER_NO_TENANT_API_EXEMPTIONS, [
    { method: "GET", path: "/api/me/email" },
    { method: "PATCH", path: "/api/me/email" },
    { method: "POST", path: "/api/ask/send-to-me" },
  ]);

  const helper = read("app/lib/auth/masterNoTenantApi.ts");
  assert.match(helper, /row\.method === method && row\.path === path/);
  assert.doesNotMatch(helper, /startsWith\("\/api\/me"\)/);
  assert.doesNotMatch(helper, /path\.startsWith\(/);

  const mw = read("middleware.ts");
  assert.match(mw, /allowsMasterNoTenantApi/);
  assert.match(mw, /isMaster:\s*isMaster/);
  assert.match(mw, /method:\s*req\.method/);
  assert.doesNotMatch(mw, /startsWith\("\/api\/me"\)/);
  assert.match(mw, /allowAllTenants/);
  assert.match(mw, /!isMaster/);
  assert.match(mw, /!forceDemo/);

  const send = read("app/lib/askSendToMe/send.ts");
  assert.match(send, /sessionIsMasterWithoutTenant/);
  assert.match(send, /selectAskHistory/);
  assert.match(send, /noTenantMasterAskSendSelection/);
  assert.match(send, /askSessionScopeKey/);
  assert.match(send, /ASK_SEND_SELECT_TENANT_HINT/);
  assert.doesNotMatch(send, /mode:\s*"combined"/);
});
