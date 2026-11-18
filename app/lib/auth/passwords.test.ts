import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { afterEach, before, mock, test } from "node:test";

let cryptShouldThrow = false;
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
            return [{ ok: false }];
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

before(async function () {
  const mod = await import("./passwords");
  verifyPassword = mod.verifyPassword;
  isNodeBcryptHash = mod.isNodeBcryptHash;
});

afterEach(function () {
  cryptShouldThrow = false;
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

test("verifyPassword $2a$ and $2y$ prefixes are Node bcrypt hashes", function () {
  assert.equal(isNodeBcryptHash("$2a$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUV"), true);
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
