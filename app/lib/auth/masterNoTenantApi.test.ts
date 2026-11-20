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
    allowsMasterNoTenantApi({ isMaster: true, method: "PATCH", path: "/api/me/email" }),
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
    allowsMasterNoTenantApi({ isMaster: true, method: "POST", path: "/api/me/email/confirm" }),
    false
  );
  assert.equal(
    allowsMasterNoTenantApi({ isMaster: true, method: "GET", path: "/api/me/email/confirm" }),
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

test("exemption list is locked to two exact paths; middleware uses it without a prefix wildcard", function () {
  assert.equal(MASTER_NO_TENANT_API_EXEMPTIONS.length, 2);
  assert.deepEqual(MASTER_NO_TENANT_API_EXEMPTIONS, [
    { method: "GET", path: "/api/me/email" },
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
