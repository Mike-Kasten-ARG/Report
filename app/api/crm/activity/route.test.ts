import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../../lib/http/internalError";

const listBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    throw new Error("listCrmActivity not stubbed");
  },
};
const createBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    throw new Error("createCrmActivity not stubbed");
  },
};

mock.module(new URL("../../../lib/crm/activityAuth.ts", import.meta.url).href, {
  namedExports: {
    requireCrmActivityApi: async function () {
      return {
        ok: true,
        tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
        userId: "u1",
        username: "mike",
        isMaster: false,
        companyTag: "yb",
        scope: { role: "salesperson", salesmanKeys: ["H"], customerNums: ["1001"] },
      };
    },
  },
});

mock.module(new URL("../../../lib/crm/activity.ts", import.meta.url).href, {
  namedExports: {
    listCrmActivity: function () {
      return listBox.impl();
    },
    crmActivityLastTouch: async function () {
      return null;
    },
    createCrmActivity: function () {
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
  'TODO(backend): GRANT SELECT, INSERT, UPDATE ON public.crm_activities to the CRM_DATABASE_URL role (see app/lib/crm/schema.sql). If the table is missing, CREATE it as the database owner — do not CREATE from the app. relation "x" does not exist SELECT entity_id, amount FROM crm_activities';
const REGEX_DB =
  'null value in column "customerId" violates not-null constraint DETAIL: Fail amount required';

test("CRM activity GET 503 setup SQL stays curated copy", async function () {
  listBox.impl = async function () {
    throw new Error(SQL_SETUP);
  };
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const res = await GET(new Request("http://local.test/api/crm/activity"));
    const body = await res.json();
    assert.equal(res.status, 503);
    assert.equal(
      body.error,
      "TODO(backend): GRANT SELECT, INSERT, UPDATE ON public.crm_activities to the CRM_DATABASE_URL role (see app/lib/crm/schema.sql). If the table is missing, CREATE it as the database owner — do not CREATE from the app."
    );
    assert.equal(JSON.stringify(body).indexOf("does not exist") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("SELECT entity_id") < 0, true);
    assert.equal(JSON.stringify(body).indexOf('relation "x"') < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("CRM activity POST raw DB text matching old regex words is 500", async function () {
  createBox.impl = async function () {
    throw new Error(REGEX_DB);
  };
  const original = console.error;
  console.error = function () {};
  try {
    const res = await POST(
      new Request("http://local.test/api/crm/activity", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ entityType: "account", entityId: "1001", body: "hello" }),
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
