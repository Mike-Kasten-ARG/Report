import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import type { CrmBookScope } from "../auth/crmRoles";
import { isClientError } from "../http/clientError";
import type { CrmAccount } from "./accountsModel";

const TENANT_A = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const TENANT_B = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const ACCOUNT_UUID = "15f130a1-65a2-45c3-8368-7c6f2acca868";
const OTHER_ACCOUNT_UUID = "cccccccc-dddd-4eee-8fff-000000000001";
const FOREIGN_ACCOUNT_UUID = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const CONTACT_UUID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const CUST_NUM = "1001";
const OTHER_CUST_NUM = "1002";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOOK_SCOPE: CrmBookScope = {
  role: "salesperson",
  salesmanKeys: ["H"],
  customerNums: [CUST_NUM],
};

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

const OTHER_ACCOUNT: CrmAccount = {
  nteCustomerId: OTHER_ACCOUNT_UUID,
  name: "Beta",
  accountNumber: OTHER_CUST_NUM,
  status: "Active",
  phone: "",
  email: "",
  creditHold: false,
  informCustomerId: OTHER_CUST_NUM,
};

type LookupOpts = {
  tenantId: string;
  companyTag?: string | null;
  accountKey: string;
  scope?: CrmBookScope | null;
};
const lookupCalls: LookupOpts[] = [];
const lookupBox: { impl: (opts: LookupOpts) => Promise<CrmAccount | null> } = {
  impl: async function (opts) {
    if (opts.tenantId !== TENANT_A) return null;
    if (opts.accountKey === CUST_NUM || opts.accountKey === ACCOUNT_UUID) return ACCOUNT;
    if (opts.accountKey === OTHER_CUST_NUM || opts.accountKey === OTHER_ACCOUNT_UUID) {
      return OTHER_ACCOUNT;
    }
    return null;
  },
};

type ContactLoad = {
  contact: {
    id: string;
    nteCustomerId: string;
    informCustomerId: string;
    fields?: Record<string, string | null> | null;
  };
};

function mockContact(opts: {
  parent?: string;
  informCustomerId?: string;
  tenantId?: string | null;
  omitTenant?: boolean;
}): ContactLoad {
  const parent = opts.parent == null ? ACCOUNT_UUID : opts.parent;
  const contact: ContactLoad["contact"] = {
    id: CONTACT_UUID,
    nteCustomerId: parent,
    informCustomerId:
      opts.informCustomerId == null
        ? parent === ACCOUNT_UUID
          ? CUST_NUM
          : ""
        : opts.informCustomerId,
  };
  if (opts.omitTenant) return { contact: contact };
  if (Object.prototype.hasOwnProperty.call(opts, "tenantId")) {
    contact.fields = { tenant_id: opts.tenantId == null ? null : opts.tenantId };
    return { contact: contact };
  }
  contact.fields = { tenant_id: TENANT_A };
  return { contact: contact };
}

const contactBox: {
  impl: (
    id: string,
    opts?: { tenantId?: string | null; companyTag?: string | null }
  ) => Promise<ContactLoad | null>;
} = {
  impl: async function (id) {
    if (id !== CONTACT_UUID) return null;
    return mockContact({});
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
    getCrmAccountByIdOrCustNum: function (opts: LookupOpts) {
      lookupCalls.push(opts);
      return lookupBox.impl(opts);
    },
  },
});

mock.module(new URL("./contacts.ts", import.meta.url).href, {
  namedExports: {
    loadCrmContact: function (
      id: string,
      opts?: { tenantId?: string | null; companyTag?: string | null }
    ) {
      return contactBox.impl(id, opts);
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

async function createAccountNote(opts: {
  tenantId: string;
  entityId: string;
  nteCustomerId?: string;
  scope?: CrmBookScope;
}) {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  return activity.createCrmActivity({
    tenantId: opts.tenantId,
    companyTag: "yb",
    scope: opts.scope || BOOK_SCOPE,
    createdBy: "mike",
    entityType: "account",
    entityId: opts.entityId,
    nteCustomerId: opts.nteCustomerId,
    body: "hello",
  });
}

function noInsert(): boolean {
  return !sqlCalls.some(function (call) {
    return /INSERT INTO public\.crm_activities/i.test(call.text);
  });
}

function postContactNote() {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  return activity.createCrmActivity({
    tenantId: TENANT_A,
    companyTag: "yb",
    scope: BOOK_SCOPE,
    entityType: "contact",
    entityId: CONTACT_UUID,
    nteCustomerId: ACCOUNT_UUID,
    body: "called",
  });
}

async function expectContactNotFound(run: () => Promise<unknown>) {
  await assert.rejects(run, function (err: unknown) {
    assert.equal(isClientError(err), true);
    if (isClientError(err)) {
      assert.equal(err.status, 404);
      assert.equal(err.message, "Contact not found");
    }
    return true;
  });
  assert.equal(noInsert(), true);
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

test("createCrmActivity passes input.scope through to the account lookup", async function () {
  await createAccountNote({ tenantId: TENANT_A, entityId: CUST_NUM, scope: BOOK_SCOPE });
  assert.ok(lookupCalls.length >= 1);
  assert.equal(lookupCalls[0].scope == null, false);
  assert.equal(lookupCalls[0].scope, BOOK_SCOPE);
  assert.deepEqual(lookupCalls[0].scope, BOOK_SCOPE);
  assert.equal(lookupCalls[0].companyTag, "yb");
});

test("createCrmActivity without scope is a typed 400 and does not insert", async function () {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  await assert.rejects(
    function () {
      return activity.createCrmActivity({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: null as unknown as CrmBookScope,
        entityType: "account",
        entityId: CUST_NUM,
        body: "hello",
      });
    },
    function (err: unknown) {
      assert.equal(isClientError(err), true);
      if (isClientError(err)) {
        assert.equal(err.status, 400);
        assert.equal(err.message, "scope is required");
      }
      return true;
    }
  );
  assert.equal(noInsert(), true);
  assert.equal(lookupCalls.length, 0);
});

test("malformed account entityId is a typed 400 and does not insert", async function () {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  await assert.rejects(
    function () {
      return activity.createCrmActivity({
        tenantId: TENANT_A,
        scope: BOOK_SCOPE,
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
  assert.equal(noInsert(), true);
});

test("uuid-targeted contact activity still inserts contact_id", async function () {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  const note = await activity.createCrmActivity({
    tenantId: TENANT_A,
    companyTag: "yb",
    scope: BOOK_SCOPE,
    entityType: "contact",
    entityId: CONTACT_UUID,
    body: "called",
  });
  const bound = boundOf(lastInsert());
  assert.equal(bound.contact_id, CONTACT_UUID);
  assert.equal(bound.customer_id, ACCOUNT_UUID);
  assert.equal(bound.account_cust_num, CUST_NUM);
  assert.equal(note.entityType, "contact");
  assert.equal(note.entityId, CONTACT_UUID);
  assert.equal(lookupCalls[0].scope, BOOK_SCOPE);
});

test("contact note whose stored parent uuid is out of tenant/book is 404 and does not insert", async function () {
  const orig = contactBox.impl;
  contactBox.impl = async function (id) {
    if (id !== CONTACT_UUID) return null;
    return mockContact({ parent: FOREIGN_ACCOUNT_UUID });
  };
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  try {
    await assert.rejects(
      function () {
        return activity.createCrmActivity({
          tenantId: TENANT_A,
          companyTag: "yb",
          scope: BOOK_SCOPE,
          entityType: "contact",
          entityId: CONTACT_UUID,
          body: "called",
        });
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
    assert.equal(noInsert(), true);
  } finally {
    contactBox.impl = orig;
  }
});

test("contact note whose nteCustomerId uuid is out of tenant/book is 404 and does not insert", async function () {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  await assert.rejects(
    function () {
      return activity.createCrmActivity({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: BOOK_SCOPE,
        entityType: "contact",
        entityId: CONTACT_UUID,
        nteCustomerId: FOREIGN_ACCOUNT_UUID,
        body: "called",
      });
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
  assert.equal(noInsert(), true);
});

test("contact note with in-book nteCustomerId and out-of-book parent is 404 and does not insert", async function () {
  const orig = contactBox.impl;
  contactBox.impl = async function (id) {
    if (id !== CONTACT_UUID) return null;
    return mockContact({ parent: FOREIGN_ACCOUNT_UUID });
  };
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  try {
    await assert.rejects(
      function () {
        return activity.createCrmActivity({
          tenantId: TENANT_A,
          companyTag: "yb",
          scope: BOOK_SCOPE,
          entityType: "contact",
          entityId: CONTACT_UUID,
          nteCustomerId: ACCOUNT_UUID,
          body: "called",
        });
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
    assert.equal(noInsert(), true);
    assert.equal(
      lookupCalls.some(function (call) {
        return call.accountKey === ACCOUNT_UUID;
      }),
      true
    );
    assert.equal(
      lookupCalls.some(function (call) {
        return call.accountKey === FOREIGN_ACCOUNT_UUID;
      }),
      true
    );
  } finally {
    contactBox.impl = orig;
  }
});

test("contact note for another tenant is 404 and does not insert", async function () {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  await assert.rejects(
    function () {
      return activity.createCrmActivity({
        tenantId: TENANT_B,
        companyTag: "yb",
        scope: BOOK_SCOPE,
        entityType: "contact",
        entityId: CONTACT_UUID,
        nteCustomerId: ACCOUNT_UUID,
        body: "called",
      });
    },
    function (err: unknown) {
      assert.equal(isClientError(err), true);
      if (isClientError(err)) {
        assert.equal(err.status, 404);
        assert.equal(err.message, "Contact not found");
      }
      return true;
    }
  );
  assert.equal(noInsert(), true);
  assert.equal(lookupCalls.length, 0);
});

test("cross-tenant orphan contact is 404 and does not insert", async function () {
  const orig = contactBox.impl;
  contactBox.impl = async function (id) {
    if (id !== CONTACT_UUID) return null;
    return mockContact({ parent: "", informCustomerId: "", tenantId: TENANT_B });
  };
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  try {
    await assert.rejects(
      function () {
        return activity.createCrmActivity({
          tenantId: TENANT_A,
          companyTag: "yb",
          scope: BOOK_SCOPE,
          entityType: "contact",
          entityId: CONTACT_UUID,
          nteCustomerId: ACCOUNT_UUID,
          body: "called",
        });
      },
      function (err: unknown) {
        assert.equal(isClientError(err), true);
        if (isClientError(err)) {
          assert.equal(err.status, 404);
          assert.equal(err.message, "Contact not found");
        }
        return true;
      }
    );
    assert.equal(noInsert(), true);
    assert.equal(lookupCalls.length, 0);
  } finally {
    contactBox.impl = orig;
  }
});

test("contact note whose nteCustomerId uuid and parent are both in book but differ is 400 and does not insert", async function () {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  await assert.rejects(
    function () {
      return activity.createCrmActivity({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: BOOK_SCOPE,
        entityType: "contact",
        entityId: CONTACT_UUID,
        nteCustomerId: OTHER_ACCOUNT_UUID,
        body: "called",
      });
    },
    function (err: unknown) {
      assert.equal(isClientError(err), true);
      if (isClientError(err)) {
        assert.equal(err.status, 400);
        assert.equal(err.message, "Account does not match contact");
      }
      return true;
    }
  );
  assert.equal(noInsert(), true);
  assert.equal(
    lookupCalls.some(function (call) {
      return call.accountKey === OTHER_ACCOUNT_UUID;
    }),
    true
  );
  assert.equal(
    lookupCalls.some(function (call) {
      return call.accountKey === ACCOUNT_UUID;
    }),
    true
  );
});

test("contact note with empty tenant_id is 404 and does not insert", async function () {
  const orig = contactBox.impl;
  contactBox.impl = async function (id) {
    if (id !== CONTACT_UUID) return null;
    return mockContact({ parent: ACCOUNT_UUID, tenantId: "" });
  };
  try {
    await expectContactNotFound(postContactNote);
    assert.equal(lookupCalls.length, 0);
  } finally {
    contactBox.impl = orig;
  }
});

test("contact note with null tenant_id is 404 and does not insert", async function () {
  const orig = contactBox.impl;
  contactBox.impl = async function (id) {
    if (id !== CONTACT_UUID) return null;
    return mockContact({ parent: ACCOUNT_UUID, tenantId: null });
  };
  try {
    await expectContactNotFound(postContactNote);
    assert.equal(lookupCalls.length, 0);
  } finally {
    contactBox.impl = orig;
  }
});

test("contact note with no tenant key is 404 and does not insert", async function () {
  const orig = contactBox.impl;
  contactBox.impl = async function (id) {
    if (id !== CONTACT_UUID) return null;
    return mockContact({ parent: ACCOUNT_UUID, omitTenant: true });
  };
  try {
    await expectContactNotFound(postContactNote);
    assert.equal(lookupCalls.length, 0);
  } finally {
    contactBox.impl = orig;
  }
});

test("contact note whose lookup returns null is 404 and does not insert", async function () {
  const orig = contactBox.impl;
  contactBox.impl = async function () {
    return null;
  };
  try {
    await expectContactNotFound(postContactNote);
    assert.equal(lookupCalls.length, 0);
  } finally {
    contactBox.impl = orig;
  }
});
