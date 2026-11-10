/**
 * M2: salesman-restricted sessions cannot test-send Morning Brief or edit recipients.
 */
import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { parseYearMonth } from "../../lib/parseYearMonth";
import {
  createMockSql,
  salesmanSession,
  type SessionKind,
  type SqlCall,
} from "../../lib/auth/salesmanScopeRouteHarness";
import { resetRequestSalesmanScopeForTests } from "../../lib/auth/salesmanRequestScope";

const sessionBox: { current: ReturnType<typeof salesmanSession> | null } = { current: null };
const sqlCalls: SqlCall[] = [];

mock.module(new URL("../../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return sessionBox.current;
    },
    handlers: {},
    signIn: async function () {},
    signOut: async function () {},
  },
});

mock.module(new URL("../../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createMockSql(sqlCalls);
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://briefing-salesman-gate-test";

let POST_TEST: (request: Request) => Promise<Response>;
let PUT_SETTINGS: (request: Request) => Promise<Response>;

before(async function () {
  POST_TEST = (await import("./test/route.ts")).POST as (request: Request) => Promise<Response>;
  PUT_SETTINGS = (await import("./settings/route.ts")).PUT as (request: Request) => Promise<Response>;
});

function useSession(kind: SessionKind) {
  sessionBox.current = salesmanSession(kind);
  sqlCalls.length = 0;
  resetRequestSalesmanScopeForTests();
}

function jsonRequest(path: string, body: unknown) {
  return new Request("http://local.test" + path, {
    method: path.indexOf("test") >= 0 ? "POST" : "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("restricted salesman gets 403 on briefing test-send", async function () {
  useSession("salesman");
  const res = await POST_TEST(jsonRequest("/api/briefing/test", {}));
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.error, "Forbidden");
});

test("restricted salesman gets 403 on Morning Brief recipient PUT", async function () {
  useSession("salesman");
  const res = await PUT_SETTINGS(
    jsonRequest("/api/briefing/settings", { recipients: ["mike@nipseytech.com"] })
  );
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.error, "Forbidden");
});

test("tenant admin is not blocked by the salesman briefing gate", async function () {
  useSession("tenant_admin");
  const testRes = await POST_TEST(jsonRequest("/api/briefing/test", {}));
  assert.notEqual(testRes.status, 403);
  useSession("tenant_admin");
  const putRes = await PUT_SETTINGS(
    jsonRequest("/api/briefing/settings", { recipients: ["mike@nipseytech.com"] })
  );
  assert.notEqual(putRes.status, 403);
});

test("master is not blocked by the salesman briefing gate", async function () {
  sessionBox.current = {
    user: {
      ...salesmanSession("tenant_admin").user,
      isMaster: true,
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  };
  sqlCalls.length = 0;
  resetRequestSalesmanScopeForTests();
  const testRes = await POST_TEST(jsonRequest("/api/briefing/test", {}));
  assert.notEqual(testRes.status, 403);
  const putRes = await PUT_SETTINGS(
    jsonRequest("/api/briefing/settings", { recipients: ["mike@nipseytech.com"] })
  );
  assert.notEqual(putRes.status, 403);
});
