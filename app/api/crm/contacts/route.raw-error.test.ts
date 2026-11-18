import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { CRM_GENERIC_SETUP } from "../../../lib/crm/httpError";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../../lib/http/internalError";

const listBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    throw new Error("loadCrmContacts not stubbed");
  },
};
const createBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    throw new Error("createCrmContact not stubbed");
  },
};
const loadBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    throw new Error("loadCrmContact not stubbed");
  },
};
const updateBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    throw new Error("updateCrmContact not stubbed");
  },
};

mock.module(new URL("../../../lib/crm/accountsAuth.ts", import.meta.url).href, {
  namedExports: {
    requireCrmAccountsApi: async function () {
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

mock.module(new URL("../../../lib/auth/crmRoles.ts", import.meta.url).href, {
  namedExports: {
    canEditCrmContactDetails: function () {
      return true;
    },
  },
});

mock.module(new URL("../../../lib/crm/contacts.ts", import.meta.url).href, {
  namedExports: {
    ContactsSourceError: class ContactsSourceError extends Error {
      contactTables: string[] = [];
    },
    loadCrmContacts: function () {
      return listBox.impl();
    },
    createCrmContact: function () {
      return createBox.impl();
    },
    loadCrmContact: function () {
      return loadBox.impl();
    },
    updateCrmContact: function () {
      return updateBox.impl();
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
let GET_ID: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let PATCH: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;

before(async function () {
  const list = await import("./route.ts");
  GET = list.GET;
  POST = list.POST;
  const one = await import("./[id]/route.ts");
  GET_ID = one.GET;
  PATCH = one.PATCH;
});

const SQL_SENTINEL =
  'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const SETUP_TODO =
  'TODO(backend): create public.crm_contact_overrides (tenant_id uuid, contact_id text, email text, phone text, title text) then GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_contact_overrides to the CRM_DATABASE_URL role';

function silentConsole() {
  const original = console.error;
  console.error = function () {};
  return function () {
    console.error = original;
  };
}

test("CRM contacts GET SQL sentinel is a generic 500", async function () {
  listBox.impl = async function () {
    throw new Error(SQL_SENTINEL);
  };
  const restore = silentConsole();
  try {
    const res = await GET(new Request("http://local.test/api/crm/contacts"));
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(JSON.stringify(body).indexOf("zz_sentinel_c") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("SELECT customerId") < 0, true);
  } finally {
    restore();
  }
});

test("CRM contacts POST setup TODO is a curated 503 without SQL", async function () {
  createBox.impl = async function () {
    throw new Error(SETUP_TODO);
  };
  const restore = silentConsole();
  try {
    const res = await POST(
      new Request("http://local.test/api/crm/contacts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Jane Doe" }),
      })
    );
    const body = await res.json();
    assert.equal(res.status, 503);
    assert.equal(body.error, CRM_GENERIC_SETUP);
    assert.equal(JSON.stringify(body).indexOf("TODO(backend)") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("GRANT") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("crm_contact_overrides") < 0, true);
  } finally {
    restore();
  }
});

test("CRM contacts GET allowlisted validation 4xx still passes through", async function () {
  listBox.impl = async function () {
    throw new Error("Contact id is required");
  };
  const restore = silentConsole();
  try {
    const res = await GET(new Request("http://local.test/api/crm/contacts"));
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.error, "Contact id is required");
  } finally {
    restore();
  }
});

test("CRM contact GET SQL sentinel is a generic 500", async function () {
  loadBox.impl = async function () {
    throw new Error(SQL_SENTINEL);
  };
  const restore = silentConsole();
  try {
    const res = await GET_ID(new Request("http://local.test/api/crm/contacts/c1"), { params: { id: "c1" } });
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(JSON.stringify(body).indexOf("zz_sentinel_c") < 0, true);
  } finally {
    restore();
  }
});

test("CRM contact PATCH setup TODO is a curated 503 without SQL", async function () {
  updateBox.impl = async function () {
    throw new Error(SETUP_TODO);
  };
  const restore = silentConsole();
  try {
    const res = await PATCH(
      new Request("http://local.test/api/crm/contacts/c1", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "VP", phone: "555-0100" }),
      }),
      { params: { id: "c1" } }
    );
    const body = await res.json();
    assert.equal(res.status, 503);
    assert.equal(body.error, CRM_GENERIC_SETUP);
    assert.equal(JSON.stringify(body).indexOf("TODO(backend)") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("GRANT") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("crm_contact_overrides") < 0, true);
  } finally {
    restore();
  }
});

test("CRM contact GET allowlisted 404 still passes through", async function () {
  loadBox.impl = async function () {
    throw new Error("Contact not found");
  };
  const restore = silentConsole();
  try {
    const res = await GET_ID(new Request("http://local.test/api/crm/contacts/missing"), {
      params: { id: "missing" },
    });
    const body = await res.json();
    assert.equal(res.status, 404);
    assert.equal(body.error, "Contact not found");
  } finally {
    restore();
  }
});
