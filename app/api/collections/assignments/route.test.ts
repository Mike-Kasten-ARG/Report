import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";

const TENANT = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const OTHER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const sqlState: {
  missing: boolean;
  calls: { query: string; values: unknown[] }[];
} = {
  missing: true,
  calls: [],
};

mock.module(new URL("../../../lib/collections/letterAuth.ts", import.meta.url).href, {
  namedExports: {
    requireCollectionsTenant: async function () {
      return {
        ok: true,
        userId: "u1",
        username: "mike",
        tenant: { tenantId: TENANT, tenantCompanyTag: "yb", tenantName: "Y&B" },
        companyTag: "yb",
        scope: {
          tenantIds: [TENANT],
          primary: { id: TENANT, tag: "yb", name: "Y&B" },
        },
      };
    },
  },
});

mock.module(new URL("../../../lib/demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
  },
});

mock.module(new URL("../../../lib/auth/users.ts", import.meta.url).href, {
  namedExports: {
    listUsernamesInTenant: async function (tenantId: string) {
      assert.equal(tenantId, TENANT);
      return [{ id: "u1", username: "mike" }];
    },
  },
});

mock.module(new URL("../../../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return function (strings: TemplateStringsArray, ...values: unknown[]) {
        const query = String.raw({ raw: strings });
        sqlState.calls.push({ query: query, values: values });
        if (sqlState.missing) {
          if (/CREATE TABLE|CREATE INDEX/i.test(query)) {
            throw new Error("permission denied for schema public");
          }
          throw new Error('relation "collection_assignments" does not exist');
        }
        if (/LIMIT 0/.test(query)) return Promise.resolve([]);
        if (/FROM public\.collection_assignments/.test(query) && /SELECT customer_id/.test(query)) {
          const tenantId = String(values[0] || "");
          assert.equal(tenantId, TENANT);
          assert.notEqual(tenantId, OTHER);
          return Promise.resolve([
            {
              customer_id: "C1",
              customer_name: "Acme",
              collector_label: "mike",
              assigned_by_label: "mike",
              assigned_at: "2026-11-19T00:00:00.000Z",
              reason: null,
            },
          ]);
        }
        return Promise.resolve([]);
      };
    },
  },
});

let GET: (request: Request) => Promise<Response>;

before(async function () {
  const route = await import("./route.ts");
  GET = route.GET;
});

test("GET /api/collections/assignments is 200 empty when the table is missing", async function () {
  sqlState.missing = true;
  sqlState.calls = [];
  const res = await GET(new Request("http://local.test/api/collections/assignments"));
  const body = (await res.json()) as { assignments?: unknown[]; roster?: unknown[]; error?: string };
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(body.assignments));
  assert.equal(body.assignments.length, 0);
  assert.equal(body.error, undefined);
  assert.equal(JSON.stringify(body).indexOf("503") < 0, true);
  assert.equal(JSON.stringify(body).indexOf("does not exist") < 0, true);
});

test("GET /api/collections/assignments stays scoped to the signed-in tenant", async function () {
  sqlState.missing = false;
  sqlState.calls = [];
  const res = await GET(new Request("http://local.test/api/collections/assignments"));
  const body = (await res.json()) as {
    assignments?: { customerKey?: string; owner?: string }[];
    error?: string;
  };
  assert.equal(res.status, 200);
  assert.equal(body.error, undefined);
  assert.ok(Array.isArray(body.assignments));
  assert.equal(body.assignments.length, 1);
  assert.equal(body.assignments[0].customerKey, "C1");
  const listCalls = sqlState.calls.filter(function (call) {
    return /FROM public\.collection_assignments/.test(call.query) && /SELECT customer_id/.test(call.query);
  });
  assert.ok(listCalls.length >= 1);
  for (let i = 0; i < listCalls.length; i++) {
    assert.equal(listCalls[i].values[0], TENANT);
    assert.equal(listCalls[i].values.indexOf(OTHER) < 0, true);
  }
});
