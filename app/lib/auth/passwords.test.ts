import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { afterEach, before, mock, test } from "node:test";

let cryptShouldThrow = false;
let cryptOk = false;
let cryptCalls = 0;

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      const sql: any = function (strings: TemplateStringsArray | string) {
        const text = typeof strings === "string" ? strings : Array.from(strings).join(" ");
        return Promise.resolve().then(function () {
          if (/crypt\(/i.test(text)) {
            cryptCalls += 1;
            if (cryptShouldThrow) throw new Error("gen_salt: invalid salt specification");
            return [{ ok: cryptOk }];
          }
          return [];
        });
      };
      return sql;
    },
  },
});

let verifyPassword: typeof import("./passwords").verifyPassword;
let isNodeBcryptHash: typeof import("./passwords").isNodeBcryptHash;
let isPostgresCryptBcryptHash: typeof import("./passwords").isPostgresCryptBcryptHash;

before(async function () {
  const mod = await import("./passwords");
  verifyPassword = mod.verifyPassword;
  isNodeBcryptHash = mod.isNodeBcryptHash;
  isPostgresCryptBcryptHash = mod.isPostgresCryptBcryptHash;
});

afterEach(function () {
  cryptShouldThrow = false;
  cryptOk = false;
  cryptCalls = 0;
});

test("verifyPassword $2b$ uses bcrypt.compare: wrong is false, right is true, crypt is not called", async function () {
  const password = "correct-horse-battery";
  const hash = await bcrypt.hash(password, 4);
  assert.equal(hash.indexOf("$2b$"), 0);
  assert.equal(isNodeBcryptHash(hash), true);
  assert.equal(await verifyPassword("wrong-password", hash), false);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(cryptCalls, 0);
});

test("verifyPassword $2a$ goes through SQL crypt() when crypt() returns", async function () {
  const hash = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";
  assert.equal(isPostgresCryptBcryptHash(hash), true);
  assert.equal(isNodeBcryptHash(hash), false);
  cryptOk = false;
  assert.equal(await verifyPassword("wrong-password", hash), false);
  assert.equal(cryptCalls, 1);
  cryptOk = true;
  assert.equal(await verifyPassword("any-password", hash), true);
  assert.equal(cryptCalls, 2);
});

test("verifyPassword $2a$ falls back to bcrypt.compare when crypt() throws", async function () {
  const password = "correct-horse-battery";
  const b2b = await bcrypt.hash(password, 4);
  const hash = "$2a$" + b2b.slice(4);
  cryptShouldThrow = true;
  assert.equal(await verifyPassword("wrong-password", hash), false);
  assert.equal(await verifyPassword(password, hash), true);
  assert.ok(cryptCalls >= 1);
});

test("verifyPassword $2b$ and $2y$ are Node-only; $2a$ is SQL crypt", function () {
  assert.equal(isNodeBcryptHash("$2a$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUV"), false);
  assert.equal(isPostgresCryptBcryptHash("$2a$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUV"), true);
  assert.equal(isNodeBcryptHash("$2y$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUV"), true);
  assert.equal(isNodeBcryptHash("$2b$04$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUV"), true);
  assert.equal(isNodeBcryptHash("md5notbcrypt"), false);
});

test("verifyPassword non-bcrypt crypt() failure is AUTH_CRYPT, not false", async function () {
  cryptShouldThrow = true;
  await assert.rejects(
    function () {
      return verifyPassword("any-password", "md5notbcrypt");
    },
    function (err: unknown) {
      return err instanceof Error && err.message === "AUTH_CRYPT";
    }
  );
  assert.ok(cryptCalls >= 1);
});
