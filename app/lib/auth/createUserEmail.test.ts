import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { USER_EMAIL_IN_USE, UserEmailError } from "./userEmail";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const CPG_ID = "22222222-2222-2222-2222-222222222222";

let otherEmails: string[] = [];
let uniqueError: Error | null = null;
const txnTexts: string[] = [];
const lockBinds: unknown[][] = [];

function executeCreate(text: string, values: unknown[]) {
  if (/pg_advisory_xact_lock/i.test(text)) {
    lockBinds.push(values);
    return [];
  }
  if (text.indexOf("user_email_create_commit") >= 0) {
    if (uniqueError) throw uniqueError;
    const bound = values[0] == null ? "" : String(values[0]);
    const taken = otherEmails.indexOf(bound) >= 0;
    if (taken) return [{ collision_int: 1, inserted_id: null }];
    return [
      {
        collision_int: 0,
        inserted_id: USER_ID,
      },
    ];
  }
  return [];
}

function createSql() {
  const sql: any = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    const pending = Promise.resolve().then(function () {
      if (/LOWER\(TRIM\(username\)\)/i.test(text)) return [];
      if (/FROM\s+public\.users/i.test(text) && /CAST\(id AS text\)/i.test(text)) {
        return [
          {
            id: USER_ID,
            username: "pat",
            password_hash: "x",
            is_master: false,
            force_demo: false,
            active: true,
            email: "pat@example.com",
          },
        ];
      }
      if (/FROM\s+public\.memberships/i.test(text)) return [];
      if (/FROM\s+public\.tenants/i.test(text)) {
        return [{ id: CPG_ID, name: "CPG", company_tag: "cpg", active: true, deleted_at: null }];
      }
      if (/DELETE FROM public\.memberships/i.test(text) || /INSERT INTO public\.memberships/i.test(text)) {
        return [];
      }
      return [];
    });
    return Object.assign(pending, { text: text, values: values });
  };
  sql.transaction = async function (queries: { text?: string; values?: unknown[] }[]) {
    const out: unknown[] = [];
    for (let i = 0; i < queries.length; i++) {
      const text = String(queries[i] && queries[i].text ? queries[i].text : "");
      const values = queries[i] && queries[i].values ? queries[i].values : [];
      txnTexts.push(text);
      out.push(executeCreate(text, values || []));
    }
    return out;
  };
  return sql;
}

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
  },
});

mock.module(new URL("./passwords.ts", import.meta.url).href, {
  namedExports: {
    hashPassword: async function () {
      return "hashed";
    },
    verifyPassword: async function () {
      return true;
    },
    dummyPasswordCheck: async function () {},
  },
});

let createUser: typeof import("./users").createUser;
let createEndUser: typeof import("./users").createEndUser;

before(async function () {
  const mod = await import("./users");
  createUser = mod.createUser;
  createEndUser = mod.createEndUser;
});

test("createUser collision with different case is 409 and does not INSERT", async function () {
  otherEmails = ["taken@example.com"];
  uniqueError = null;
  txnTexts.length = 0;
  await assert.rejects(
    function () {
      return createUser({
        username: "newpat",
        password: "secret",
        isMaster: false,
        tenantIds: [],
        email: "TAKEN@example.com",
      });
    },
    function (err: unknown) {
      return !!(
        err &&
        (err as UserEmailError).name === "UserEmailError" &&
        (err as UserEmailError).status === 409 &&
        (err as UserEmailError).message === USER_EMAIL_IN_USE
      );
    }
  );
  assert.equal(
    txnTexts.filter(function (text) {
      return text.indexOf("user_email_create_commit") >= 0;
    }).length,
    1
  );
});

test("createUser collision with whitespace is 409", async function () {
  otherEmails = ["taken@example.com"];
  uniqueError = null;
  await assert.rejects(
    function () {
      return createUser({
        username: "newpat",
        password: "secret",
        isMaster: false,
        tenantIds: [],
        email: "  taken@example.com  ",
      });
    },
    function (err: unknown) {
      return !!(err && (err as UserEmailError).status === 409 && (err as UserEmailError).message === USER_EMAIL_IN_USE);
    }
  );
});

test("createUser unique-constraint email error is not Username already exists", async function () {
  otherEmails = [];
  uniqueError = new Error('duplicate key value violates unique constraint "users_email_lower_idx"');
  await assert.rejects(
    function () {
      return createUser({
        username: "newpat",
        password: "secret",
        isMaster: false,
        tenantIds: [],
        email: "pat@example.com",
      });
    },
    function (err: unknown) {
      return !!(err && (err as UserEmailError).status === 409 && (err as UserEmailError).message === USER_EMAIL_IN_USE);
    }
  );
});

test("createUser takes the address lock and lower(btrim) collision check", function () {
  const src = readFileSync(new URL("./users.ts", import.meta.url), "utf8");
  const start = src.indexOf("export async function createUser");
  const end = src.indexOf("export async function createEndUser");
  const chunk = src.slice(start, end);
  assert.match(chunk, /user_email_create_commit/);
  assert.match(chunk, /pg_advisory_xact_lock\(hashtext\(\('email:' \|\| \$\{email\}::text\)\)\)/);
  assert.match(chunk, /LOWER\(BTRIM\(other\.email\)\) = \$\{email\}::text/);
  assert.match(chunk, /UserEmailError\(409, USER_EMAIL_IN_USE\)/);
  assert.match(chunk, /msg\.indexOf\("email"\) >= 0/);
  assert.equal(src.indexOf("export async function createEndUser") > 0, true);
  assert.match(src, /return createUser\(/);
});

test("createEndUser uses createUser so the email lock is shared", async function () {
  otherEmails = ["taken@example.com"];
  uniqueError = null;
  await assert.rejects(
    function () {
      return createEndUser({
        username: "endpat",
        password: "secret",
        tenantIds: [CPG_ID],
        email: "TAKEN@example.com",
      });
    },
    function (err: unknown) {
      return !!(err && (err as UserEmailError).status === 409);
    }
  );
});
