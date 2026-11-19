import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { isClientError } from "../http/clientError";
import type { CrmAccount } from "./accountsModel";

const TENANT_A = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const TENANT_B = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const ACCOUNT_UUID = "15f130a1-65a2-45c3-8368-7c6f2acca868";
const CONTACT_UUID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const CUST_NUM = "1001";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ACCOUNT: CrmAccount = {
  nteCustomerId: ACCOUNT_UUID,
  name: "Acme",
  accountNumber: CUST_NUM,
  status: "Active",
  phone: "",
  email: "",
  creditHold: false,
  informCustomerId: CUST_NUM,
};

const lookupBox: { impl: (opts: { tenantId: string; accountKey: string }) => Promise<CrmAccount | null> } = {
  impl: async function (opts) {
    if (opts.tenantId !== TENANT_A) return null;
    if (opts.accountKey === CUST_NUM || opts.accountKey === ACCOUNT_UUID) return ACCOUNT;
    return null;
  },
};

type SqlCall = { text: string; params: unknown[] };
const sqlCalls: SqlCall[] = [];

function isUuid(value: unknown): boolean {
  return UUID_RE.test(String(value || ""));
}

function uuidError(value: string): Error {
  return new Error('invalid input syntax for type uuid: "' + value + '" SELECT customer_id FROM crm_activities');
}

function activityColumns(): Record<string, unknown>[] {
  return [
    "id",
    "tenant_id",
    "customer_id",
    "account_cust_num",
    "contact_id",
    "opportunity_id",
    "type",
    "subject",
    "body",
    "created_by",
    "created_at",
    "updated_at",
  ].map(function (name) {
    return { column_name: name };
  });
}

function boundInsert(text: string, params: unknown[]): Record<string, unknown> {
  const match = text.match(/INSERT INTO public\.crm_activities \(([^)]+)\)/i);
  assert.ok(match, "expected crm_activities INSERT");
  const names = match[1].split(",").map(function (name) {
    return name.trim();
  });
  const bound: Record<string, unknown> = {};
  for (let i = 0; i < names.length; i++) bound[names[i]] = params[i];
  const uuidCols = ["customer_id", "nte_customer_id", "id"];
  for (let i = 0; i < uuidCols.length; i++) {
    const value = bound[uuidCols[i]];
    if (value != null && value !== "" && !isUuid(value)) throw uuidError(String(value));
  }
  return bound;
}

function returningRow(bound: Record<string, unknown>): Record<string, unknown> {
  return {
    id: bound.id,
    tenant_id: bound.tenant_id,
    type: bound.type,
    body: bound.body,
    subject: bound.subject,
    account_cust_num: bound.account_cust_num,
    customer_id: bound.customer_id,
    contact_id: bound.contact_id,
    opportunity_id: bound.opportunity_id,
    created_by: bound.created_by,
    created_at: bound.created_at || "2026-09-16T05:00:00.000Z",
    updated_at: bound.updated_at || "2026-09-16T05:00:00.000Z",
  };
}

function createMockSql() {
  async function query(text: string, params: unknown[] = []) {
    sqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text)) return activityColumns();
    if (/INSERT INTO public\.crm_activities/i.test(text)) {
      return [returningRow(boundInsert(text, params))];
    }
    return [];
  }
  const sql = function (text: string, params?: unknown[]) {
    return query(text, params || []);
  };
  (sql as { query: typeof query }).query = query;
  return sql;
}

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getCrmSql: function () {
      return createMockSql();
    },
  },
});

mock.module(new URL("./accounts.ts", import.meta.url).href, {
  namedExports: {
    getCrmAccountByIdOrCustNum: function (opts: { tenantId: string; accountKey: string }) {
      return lookupBox.impl(opts);
    },
  },
});

let activity: typeof import("./activity.ts");

before(async function () {
  activity = await import("./activity.ts");
});

function lastInsert(): SqlCall {
  for (let i = sqlCalls.length - 1; i >= 0; i--) {
    if (/INSERT INTO public\.crm_activities/i.test(sqlCalls[i].text)) return sqlCalls[i];
  }
  throw new Error("missing crm_activities INSERT");
}

function boundOf(call: SqlCall): Record<string, unknown> {
  return boundInsert(call.text, call.params);
}

async function createAccountNote(opts: { tenantId: string; entityId: string; nteCustomerId?: string }) {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  return activity.createCrmActivity({
    tenantId: opts.tenantId,
    companyTag: "yb",
    createdBy: "mike",
    entityType: "account",
    entityId: opts.entityId,
    nteCustomerId: opts.nteCustomerId,
    body: "hello",
  });
}

test("POST account note targeted by customer number saves without uuid-casting customer_id", async function () {
  const note = await createAccountNote({ tenantId: TENANT_A, entityId: CUST_NUM });
  const bound = boundOf(lastInsert());
  assert.equal(bound.account_cust_num, CUST_NUM);
  assert.equal(bound.customer_id, ACCOUNT_UUID);
  assert.equal(bound.type, "note");
  assert.equal(bound.body, "hello");
  assert.equal(note.entityType, "account");
  assert.equal(note.nteCustomerId, CUST_NUM);
  assert.equal(JSON.stringify(bound).indexOf("invalid input syntax") < 0, true);
});

test("POST account note targeted by uuid still writes customer_id", async function () {
  const note = await createAccountNote({ tenantId: TENANT_A, entityId: ACCOUNT_UUID });
  const bound = boundOf(lastInsert());
  assert.equal(bound.customer_id, ACCOUNT_UUID);
  assert.equal(isUuid(bound.customer_id), true);
  assert.equal(note.entityId, ACCOUNT_UUID);
});

test("malformed account entityId is a typed 400 and does not insert", async function () {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  await assert.rejects(
    function () {
      return activity.createCrmActivity({
        tenantId: TENANT_A,
        entityType: "account",
        entityId: { id: CUST_NUM },
        body: "hello",
      });
    },
    function (err: unknown) {
      assert.equal(isClientError(err), true);
      if (isClientError(err)) {
        assert.equal(err.status, 400);
        assert.equal(err.message, "entityId is invalid");
      }
      return true;
    }
  );
  assert.equal(
    sqlCalls.some(function (call) {
      return /INSERT INTO public\.crm_activities/i.test(call.text);
    }),
    false
  );
});

test("cross-tenant customer number is 404 and does not insert", async function () {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  await assert.rejects(
    function () {
      return createAccountNote({ tenantId: TENANT_B, entityId: CUST_NUM });
    },
    function (err: unknown) {
      assert.equal(isClientError(err), true);
      if (isClientError(err)) {
        assert.equal(err.status, 404);
        assert.equal(err.message, "Account not found");
      }
      return true;
    }
  );
  assert.equal(
    sqlCalls.some(function (call) {
      return /INSERT INTO public\.crm_activities/i.test(call.text);
    }),
    false
  );
});

test("uuid-targeted contact activity still inserts contact_id", async function () {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  const note = await activity.createCrmActivity({
    tenantId: TENANT_A,
    entityType: "contact",
    entityId: CONTACT_UUID,
    body: "called",
  });
  const bound = boundOf(lastInsert());
  assert.equal(bound.contact_id, CONTACT_UUID);
  assert.equal(bound.customer_id, null);
  assert.equal(note.entityType, "contact");
  assert.equal(note.entityId, CONTACT_UUID);
});
