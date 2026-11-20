import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { COLLECTIONS_GENERIC_SETUP } from "../../../../lib/collections/httpError";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../../../lib/http/internalError";

const TENANT = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const OTHER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

function dbError(message: string, code?: string) {
  const err = new Error(message) as Error & { code?: string };
  if (code) err.code = code;
  return err;
}

type SqlMode =
  | "ok"
  | "missing"
  | "missing-no-code"
  | "list-undefined-table"
  | "undefined-column"
  | "select-denied"
  | "connection"
  | "syntax";

const sqlState: {
  mode: SqlMode;
  calls: { query: string; values: unknown[] }[];
} = {
  mode: "missing",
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
        if (sqlState.mode === "missing") {
          if (/CREATE TABLE|CREATE INDEX/i.test(query)) {
            throw dbError("permission denied for schema public", "42501");
          }
          throw dbError('relation "collection_letter_sends" does not exist', "42P01");
        }
        if (sqlState.mode === "missing-no-code") {
          if (/CREATE TABLE|CREATE INDEX/i.test(query)) {
            throw dbError("permission denied for schema public");
          }
          throw dbError('relation "collection_letter_sends" does not exist');
        }
        if (sqlState.mode === "list-undefined-table") {
          if (/LIMIT 0/.test(query)) return Promise.resolve([]);
          throw dbError('relation "collection_letter_sends" does not exist', "42P01");
        }
        if (sqlState.mode === "undefined-column") {
          throw dbError('column "recipient_email" does not exist', "42703");
        }
        if (sqlState.mode === "select-denied") {
          throw dbError("permission denied for table collection_letter_sends", "42501");
        }
        if (sqlState.mode === "connection") {
          throw dbError("Connection terminated unexpectedly");
        }
        if (sqlState.mode === "syntax") {
          throw dbError('syntax error at or near "SELECT"', "42601");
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

async function getJson() {
  const original = console.error;
  console.error = function () {};
  try {
    const res = await GET(new Request("http://local.test/api/collections/letters/sends"));
    const body = (await res.json()) as { events?: { customerId?: string }[]; error?: string; code?: string };
    return { res: res, body: body };
  } finally {
    console.error = original;
  }
}

test("GET /api/collections/letters/sends is 200 empty when the table is missing (42P01) and CREATE is denied (42501)", async function () {
  sqlState.mode = "missing";
  sqlState.calls = [];
  const { res, body } = await getJson();
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(body.events));
  assert.equal(body.events.length, 0);
  assert.equal(body.error, undefined);
  assert.equal(JSON.stringify(body).indexOf("Something went wrong") < 0, true);
  assert.equal(JSON.stringify(body).indexOf("does not exist") < 0, true);
});

test("GET /api/collections/letters/sends is 200 empty when list SELECT is 42P01", async function () {
  sqlState.mode = "list-undefined-table";
  sqlState.calls = [];
  const { res, body } = await getJson();
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(body.events));
  assert.equal(body.events.length, 0);
  assert.equal(body.error, undefined);
});

test("GET /api/collections/letters/sends stays scoped to the signed-in tenant", async function () {
  sqlState.mode = "ok";
  sqlState.calls = [];
  const { res, body } = await getJson();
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

test("GET /api/collections/letters/sends is 503 on missing column 42703", async function () {
  sqlState.mode = "undefined-column";
  sqlState.calls = [];
  const { res, body } = await getJson();
  assert.equal(res.status, 503);
  assert.equal(body.error, COLLECTIONS_GENERIC_SETUP);
  assert.equal(JSON.stringify(body).indexOf("42703") < 0, true);
  assert.equal(JSON.stringify(body).indexOf("does not exist") < 0, true);
  assert.equal(JSON.stringify(body).indexOf("recipient_email") < 0, true);
});

test("GET /api/collections/letters/sends is 503 on SELECT-denied 42501", async function () {
  sqlState.mode = "select-denied";
  sqlState.calls = [];
  const { res, body } = await getJson();
  assert.equal(res.status, 503);
  assert.equal(body.error, COLLECTIONS_GENERIC_SETUP);
  assert.equal(JSON.stringify(body).indexOf("42501") < 0, true);
  assert.equal(JSON.stringify(body).indexOf("permission denied") < 0, true);
});

test("GET /api/collections/letters/sends is 200 empty when 42P01/42501 have no .code", async function () {
  sqlState.mode = "missing-no-code";
  sqlState.calls = [];
  const { res, body } = await getJson();
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(body.events));
  assert.equal(body.events.length, 0);
  assert.equal(body.error, undefined);
  assert.equal(JSON.stringify(body).indexOf("does not exist") < 0, true);
  assert.equal(JSON.stringify(body).indexOf("permission denied") < 0, true);
});

test("GET /api/collections/letters/sends is 500 generic on a connection error", async function () {
  sqlState.mode = "connection";
  sqlState.calls = [];
  const { res, body } = await getJson();
  assert.equal(res.status, 500);
  assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
  assert.equal(body.code, INTERNAL_ERROR_CODE);
  assert.notEqual(body.error, COLLECTIONS_GENERIC_SETUP);
  assert.equal(JSON.stringify(body).indexOf("Connection terminated") < 0, true);
});

test("GET /api/collections/letters/sends is 500 generic on a syntax error", async function () {
  sqlState.mode = "syntax";
  sqlState.calls = [];
  const { res, body } = await getJson();
  assert.equal(res.status, 500);
  assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
  assert.equal(body.code, INTERNAL_ERROR_CODE);
  assert.notEqual(body.error, COLLECTIONS_GENERIC_SETUP);
  assert.equal(JSON.stringify(body).indexOf("syntax error") < 0, true);
});
