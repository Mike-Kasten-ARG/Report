import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { CRM_GENERIC_SETUP } from "../../../lib/crm/httpError";
import { clientError } from "../../../lib/http/clientError";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../../lib/http/internalError";

const listCalls: unknown[] = [];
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
const createCalls: unknown[] = [];
const GATED_SCOPE = { role: "salesperson", salesmanKeys: ["H"], customerNums: ["1001"] };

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
        scope: GATED_SCOPE,
      };
    },
  },
});

mock.module(new URL("../../../lib/crm/activity.ts", import.meta.url).href, {
  namedExports: {
    listCrmActivity: function (input: unknown) {
      listCalls.push(input);
      return listBox.impl();
    },
    crmActivityLastTouch: async function () {
      return null;
    },
    createCrmActivity: function (input: unknown) {
      createCalls.push(input);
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

test("CRM activity GET passes gated.scope and gated.companyTag into listCrmActivity", async function () {
  listCalls.length = 0;
  listBox.impl = async function () {
    return [];
  };
  const res = await GET(
    new Request("http://local.test/api/crm/activity?entityType=account&entityId=1001")
  );
  assert.equal(res.status, 200);
  assert.equal(listCalls.length, 1);
  const input = listCalls[0] as { companyTag?: unknown; scope?: unknown; entityType?: unknown; entityId?: unknown };
  assert.equal(input.companyTag, "yb");
  assert.equal(input.scope == null, false);
  assert.equal(input.scope, GATED_SCOPE);
  assert.deepEqual(input.scope, GATED_SCOPE);
  assert.equal(input.entityType, "account");
  assert.equal(input.entityId, "1001");
});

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
    assert.equal(body.error, CRM_GENERIC_SETUP);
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

const ACCOUNT_UUID = "15f130a1-65a2-45c3-8368-7c6f2acca868";
const CONTACT_UUID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";

function savedNote(partial: { entityType: string; entityId: string; nteCustomerId?: string }) {
  return {
    id: "n1",
    tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    entityType: partial.entityType,
    entityId: partial.entityId,
    entityName: partial.entityId,
    nteCustomerId: partial.nteCustomerId || "",
    contactId: partial.entityType === "contact" ? partial.entityId : "",
    opportunityId: "",
    noteType: "note",
    subject: "hello",
    body: "hello",
    createdBy: "mike",
    createdAt: "2026-09-16T05:00:00.000Z",
    updatedAt: "2026-09-16T05:00:00.000Z",
    href: "/crm/accounts/" + partial.entityId,
  };
}

function postBody(payload: unknown) {
  return new Request("http://local.test/api/crm/activity", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

test("CRM activity POST customer-number account target saves", async function () {
  createBox.impl = async function () {
    return savedNote({ entityType: "account", entityId: ACCOUNT_UUID, nteCustomerId: "1001" });
  };
  const res = await POST(postBody({ entityType: "account", entityId: "1001", body: "hello" }));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.note.entityType, "account");
  assert.equal(body.note.nteCustomerId, "1001");
  assert.equal(JSON.stringify(body).indexOf("invalid input syntax") < 0, true);
});

test("CRM activity POST passes gated.scope and gated.companyTag through", async function () {
  createCalls.length = 0;
  createBox.impl = async function () {
    return savedNote({ entityType: "account", entityId: ACCOUNT_UUID, nteCustomerId: "1001" });
  };
  const res = await POST(postBody({ entityType: "account", entityId: "1001", body: "hello" }));
  assert.equal(res.status, 200);
  assert.equal(createCalls.length, 1);
  const input = createCalls[0] as { companyTag?: unknown; scope?: unknown };
  assert.equal(input.companyTag, "yb");
  assert.equal(input.scope == null, false);
  assert.equal(input.scope, GATED_SCOPE);
  assert.deepEqual(input.scope, GATED_SCOPE);
});

test("CRM activity POST uuid account target still saves", async function () {
  createBox.impl = async function () {
    return savedNote({ entityType: "account", entityId: ACCOUNT_UUID, nteCustomerId: "1001" });
  };
  const res = await POST(postBody({ entityType: "account", entityId: ACCOUNT_UUID, body: "hello" }));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.note.entityId, ACCOUNT_UUID);
});

test("CRM activity POST uuid contact target still saves", async function () {
  createBox.impl = async function () {
    return savedNote({ entityType: "contact", entityId: CONTACT_UUID });
  };
  const res = await POST(postBody({ entityType: "contact", entityId: CONTACT_UUID, body: "called" }));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.note.entityType, "contact");
  assert.equal(body.note.entityId, CONTACT_UUID);
});

test("CRM activity POST malformed entityId is curated 400", async function () {
  createBox.impl = async function () {
    throw clientError(400, "entityId is invalid");
  };
  const res = await POST(postBody({ entityType: "account", entityId: { id: "1001" }, body: "hello" }));
  const body = await res.json();
  const dumped = JSON.stringify(body);
  assert.equal(res.status, 400);
  assert.equal(body.error, "entityId is invalid");
  assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
  assert.equal(dumped.indexOf("invalid input syntax") < 0, true);
  assert.equal(dumped.indexOf("customerId") < 0, true);
});

test("CRM activity POST cross-tenant customer number is 404", async function () {
  createBox.impl = async function () {
    throw clientError(404, "Account not found");
  };
  const res = await POST(postBody({ entityType: "account", entityId: "1001", body: "hello" }));
  const body = await res.json();
  const dumped = JSON.stringify(body);
  assert.equal(res.status, 404);
  assert.equal(body.error, "Account not found");
  assert.equal(dumped.indexOf("1001") < 0, true);
  assert.equal(dumped.indexOf("invalid input syntax") < 0, true);
});

test("CRM activity POST missing contact is curated 404", async function () {
  createBox.impl = async function () {
    throw clientError(404, "Contact not found");
  };
  const res = await POST(
    postBody({
      entityType: "contact",
      entityId: CONTACT_UUID,
      nteCustomerId: ACCOUNT_UUID,
      body: "called",
    })
  );
  const body = await res.json();
  assert.equal(res.status, 404);
  assert.equal(body.error, "Contact not found");
});

test("CRM activity POST contact account mismatch is curated 400", async function () {
  createBox.impl = async function () {
    throw clientError(400, "Account does not match contact");
  };
  const res = await POST(
    postBody({
      entityType: "contact",
      entityId: CONTACT_UUID,
      nteCustomerId: ACCOUNT_UUID,
      body: "called",
    })
  );
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, "Account does not match contact");
});

test("CRM activity POST uuid driver text stays generic 500", async function () {
  createBox.impl = async function () {
    throw new Error('invalid input syntax for type uuid: "1001" zz_sentinel_c');
  };
  const original = console.error;
  console.error = function () {};
  try {
    const res = await POST(postBody({ entityType: "account", entityId: "1001", body: "hello" }));
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(dumped.indexOf("1001") < 0, true);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("invalid input syntax") < 0, true);
  } finally {
    console.error = original;
  }
});
