import assert from "node:assert/strict";
import { before, mock, test } from "node:test";

const TENANT = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const OTHER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const sqlState: {
  missing: boolean;
  calls: { query: string; values: unknown[] }[];
} = {
  missing: true,
  calls: [],
};

mock.module(new URL("../../../../lib/collections/letterAuth.ts", import.meta.url).href, {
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

mock.module(new URL("../../../../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return function (strings: TemplateStringsArray, ...values: unknown[]) {
        const query = String.raw({ raw: strings });
        sqlState.calls.push({ query: query, values: values });
        if (sqlState.missing) {
          if (/CREATE TABLE|CREATE INDEX/i.test(query)) {
            throw new Error("permission denied for schema public");
          }
          throw new Error('relation "collection_letter_sends" does not exist');
        }
        if (/LIMIT 0/.test(query)) return Promise.resolve([]);
        if (/FROM public\.collection_letter_sends/.test(query) && /SELECT id/.test(query)) {
          const tenantId = String(values[0] || "");
          assert.equal(tenantId, TENANT);
          assert.notEqual(tenantId, OTHER);
          return Promise.resolve([
            {
              id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
              letter_type_id: "reminder",
              customer_id: "C1",
              customer_name: "Acme",
              invoice_ids: ["INV-1"],
              invoice_fingerprint: "inv-1",
              recipient_email: "ap@acme.com",
              email_status: "found",
              email_source: "override",
              subject: "Reminder",
              filename: "letter.pdf",
              message_text: "Hello",
              send_mode: "mock",
              status: "mocked",
              skip_reason: null,
              error: null,
              provider: "mock",
              provider_message_id: "mock_1",
              duplicate_of: null,
              created_by: "mike",
              created_by_user_id: "u1",
              created_at: "2026-11-19T00:00:00.000Z",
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

test("GET /api/collections/letters/sends is 200 empty when the table is missing", async function () {
  sqlState.missing = true;
  sqlState.calls = [];
  const original = console.error;
  console.error = function () {};
  try {
    const res = await GET(new Request("http://local.test/api/collections/letters/sends"));
    const body = (await res.json()) as { events?: unknown[]; error?: string };
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(body.events));
    assert.equal(body.events.length, 0);
    assert.equal(body.error, undefined);
    assert.equal(JSON.stringify(body).indexOf("Something went wrong") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("does not exist") < 0, true);
  } finally {
    console.error = original;
  }
});

test("GET /api/collections/letters/sends stays scoped to the signed-in tenant", async function () {
  sqlState.missing = false;
  sqlState.calls = [];
  const res = await GET(new Request("http://local.test/api/collections/letters/sends"));
  const body = (await res.json()) as { events?: { customerId?: string }[]; error?: string };
  assert.equal(res.status, 200);
  assert.equal(body.error, undefined);
  assert.ok(Array.isArray(body.events));
  assert.equal(body.events.length, 1);
  assert.equal(body.events[0].customerId, "C1");
  const listCalls = sqlState.calls.filter(function (call) {
    return /FROM public\.collection_letter_sends/.test(call.query) && /SELECT id/.test(call.query);
  });
  assert.ok(listCalls.length >= 1);
  for (let i = 0; i < listCalls.length; i++) {
    assert.equal(listCalls[i].values[0], TENANT);
    assert.equal(listCalls[i].values.indexOf(OTHER) < 0, true);
  }
});
