import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { COLLECTIONS_GENERIC_SETUP } from "../../../lib/collections/httpError";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../../lib/http/internalError";

const listBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    throw new Error("listPromises not stubbed");
  },
};
const createBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    throw new Error("createPromise not stubbed");
  },
};

mock.module(new URL("../../../lib/collections/letterAuth.ts", import.meta.url).href, {
  namedExports: {
    requireCollectionsTenantScope: async function () {
      return {
        ok: true,
        userId: "u1",
        username: "mike",
        tenant: { tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b" },
        scope: { tenantIds: ["57baba9b-11f3-4fb2-af43-a0354a48421b"], primary: { id: "57baba9b-11f3-4fb2-af43-a0354a48421b", tag: "yb", name: "Y&B" } },
        companyTag: "yb",
      };
    },
    requireCollectionsTenant: async function () {
      return {
        ok: true,
        userId: "u1",
        username: "mike",
        tenant: { tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b", tenantCompanyTag: "yb", tenantName: "Y&B" },
        companyTag: "yb",
        scope: { tenantIds: ["57baba9b-11f3-4fb2-af43-a0354a48421b"], primary: { id: "57baba9b-11f3-4fb2-af43-a0354a48421b", tag: "yb", name: "Y&B" } },
      };
    },
  },
});

mock.module(new URL("../../../lib/collections/store.ts", import.meta.url).href, {
  namedExports: {
    listPromises: function () {
      return listBox.impl();
    },
    listNotes: async function () {
      return [];
    },
    getPromiseWorkflowCaps: async function () {
      return { promisedAt: true, paidAmount: true };
    },
    createPromise: function () {
      return createBox.impl();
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

let GET: (request: Request) => Promise<Response>;
let POST: (request: Request) => Promise<Response>;

before(async function () {
  const route = await import("./route.ts");
  GET = route.GET;
  POST = route.POST;
});

const SQL_SETUP =
  'TODO(backend): GRANT SELECT/INSERT on collection_promises. relation "x" does not exist SELECT amount, customerId FROM collection_promises WHERE 1=1';
const REGEX_DB =
  'null value in column "customerId" violates not-null constraint DETAIL: Fail amount required';

test("collections promises GET 503 setup SQL stays curated copy", async function () {
  listBox.impl = async function () {
    throw new Error(SQL_SETUP);
  };
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const res = await GET(new Request("http://local.test/api/collections/promises"));
    const body = await res.json();
    assert.equal(res.status, 503);
    assert.equal(body.error, COLLECTIONS_GENERIC_SETUP);
    assert.equal(JSON.stringify(body).indexOf("does not exist") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("SELECT amount") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("relation") < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("collections promises POST raw DB text matching old regex words is 500", async function () {
  createBox.impl = async function () {
    throw new Error(REGEX_DB);
  };
  const original = console.error;
  console.error = function () {};
  try {
    const res = await POST(
      new Request("http://local.test/api/collections/promises", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ customerId: "C1", amount: 10 }),
      })
    );
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(JSON.stringify(body).indexOf("customerId") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("amount required") < 0, true);
  } finally {
    console.error = original;
  }
});
