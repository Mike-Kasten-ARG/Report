import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { before, mock, test } from "node:test";

const sqlCalls: { strings: string[]; values: unknown[] }[] = [];
let userRows: Record<string, unknown>[] = [];

function createSql() {
  const sql: {
    (strings: TemplateStringsArray | string, ...values: unknown[]): Promise<Record<string, unknown>[]>;
  } = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    sqlCalls.push({ strings: parts, values: values });
    const text = parts.join(" ");
    if (/FROM\s+public\.users/i.test(text)) {
      if (/crypt\s*\(/i.test(text)) {
        const hash =
          userRows[0] && typeof userRows[0].password_hash === "string" ? String(userRows[0].password_hash) : "";
        if (hash.indexOf("$2b$") === 0 || hash.indexOf("$2y$") === 0) {
          throw new Error("gen_salt: invalid salt specification");
        }
      }
      return Promise.resolve(userRows);
    }
    if (/crypt\s*\(/i.test(text)) return Promise.resolve([{ ok: false }]);
    return Promise.resolve([]);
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

let authenticateUser: typeof import("./users").authenticateUser;

before(async function () {
  ({ authenticateUser } = await import("./users"));
});

test("unknown user still runs SQL crypt() against a dummy hash", async function () {
  sqlCalls.length = 0;
  userRows = [];
  const password = "timing-secret";
  const result = await authenticateUser("nobody-xyz", password);
  assert.equal(result.error, "not_found");
  const dummy = sqlCalls.filter(function (call) {
    const text = call.strings.join(" ");
    return /crypt\s*\(/i.test(text) && !/FROM\s+public\.users/i.test(text);
  });
  assert.equal(dummy.length, 1);
  assert.ok(dummy[0].values.indexOf(password) >= 0);
  const hash = dummy[0].values.find(function (value) {
    return typeof value === "string" && value.indexOf("$2a$") === 0;
  });
  assert.equal(typeof hash, "string");
});

test("login $2b$ hash: wrong password is bad_password, right password succeeds", async function () {
  const password = "correct-horse-2b-login";
  const hash = await bcrypt.hash(password, 4);
  assert.equal(hash.indexOf("$2b$"), 0);
  userRows = [
    {
      id: "11111111-1111-1111-1111-111111111111",
      username: "bob",
      password_hash: hash,
      is_master: false,
      active: true,
      pw_ok: false,
    },
  ];
  const wrong = await authenticateUser("bob", "bad-password");
  assert.equal(wrong.error, "bad_password");
  assert.equal(wrong.user, undefined);
  const right = await authenticateUser("bob", password);
  assert.equal(right.error, undefined);
  assert.ok(right.user);
  assert.equal(right.user && right.user.username, "bob");
});

test("wrong password uses crypt() on the users row, not the dummy-only path", async function () {
  sqlCalls.length = 0;
  userRows = [
    {
      id: "11111111-1111-1111-1111-111111111111",
      username: "bob",
      password_hash: "$2a$10$abcdefghijklmnopqrstuvuABCDEFGHIJKLMNOPQRSTUV",
      is_master: false,
      active: true,
      pw_ok: false,
    },
  ];
  const result = await authenticateUser("bob", "bad-password");
  assert.equal(result.error, "bad_password");
  const userSelect = sqlCalls.filter(function (call) {
    return /FROM\s+public\.users/i.test(call.strings.join(" ")) && /crypt\s*\(/i.test(call.strings.join(" "));
  });
  assert.ok(userSelect.length >= 1);
});
