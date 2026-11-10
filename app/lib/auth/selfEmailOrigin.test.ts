import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { selfEmailOriginAllowed } from "./selfEmailOrigin";

function patchReq(headers: Record<string, string>, url?: string) {
  return new Request(url || "http://local.test/api/me/email", {
    method: "PATCH",
    headers: headers,
  });
}

test("selfEmailOriginAllowed allows missing Origin and Referer", function () {
  assert.equal(selfEmailOriginAllowed(patchReq({})), true);
  assert.equal(selfEmailOriginAllowed(patchReq({ host: "local.test" })), true);
});

test("missing Origin/Referer relies on SameSite=Lax session cookie (Auth.js default)", function () {
  const origin = readFileSync(join(process.cwd(), "app/lib/auth/selfEmailOrigin.ts"), "utf8");
  const auth = readFileSync(join(process.cwd(), "auth.config.ts"), "utf8");
  assert.match(origin, /SameSite=Lax/);
  assert.match(origin, /does not override cookies\.sessionToken\.sameSite to "none"/);
  assert.match(auth, /SameSite=Lax/);
  assert.doesNotMatch(auth, /sameSite:\s*["']none["']/);
});

test("selfEmailOriginAllowed allows Origin that matches Host", function () {
  assert.equal(
    selfEmailOriginAllowed(patchReq({ origin: "http://local.test", host: "local.test" })),
    true
  );
  assert.equal(
    selfEmailOriginAllowed(patchReq({ origin: "https://app.example:8443", host: "app.example:8443" })),
    true
  );
});

test("selfEmailOriginAllowed strips default :443 and :80 and lowercases", function () {
  assert.equal(
    selfEmailOriginAllowed(
      patchReq({ origin: "https://app.example:443", host: "app.example" })
    ),
    true
  );
  assert.equal(
    selfEmailOriginAllowed(
      patchReq({ origin: "https://app.example", host: "APP.EXAMPLE:443" })
    ),
    true
  );
  assert.equal(
    selfEmailOriginAllowed(patchReq({ origin: "http://app.example:80", host: "app.example" })),
    true
  );
  assert.equal(
    selfEmailOriginAllowed(
      patchReq({ origin: "https://app.example:8443", host: "app.example:443" })
    ),
    false
  );
});

test("selfEmailOriginAllowed uses Host only and ignores client x-forwarded-host", function () {
  assert.equal(
    selfEmailOriginAllowed(
      patchReq({
        origin: "https://evil.example",
        host: "local.test",
        "x-forwarded-host": "evil.example",
      })
    ),
    false
  );
  assert.equal(
    selfEmailOriginAllowed(
      patchReq({
        origin: "https://local.test",
        host: "local.test",
        "x-forwarded-host": "evil.example",
      })
    ),
    true
  );
  const src = readFileSync(join(process.cwd(), "app/lib/auth/selfEmailOrigin.ts"), "utf8");
  assert.match(src, /do not read x-forwarded-host/i);
  assert.doesNotMatch(src, /headers\.get\(["']x-forwarded-host["']\)/);
});

test("selfEmailOriginAllowed fails closed for a cross-origin Origin", function () {
  assert.equal(
    selfEmailOriginAllowed(patchReq({ origin: "https://evil.example", host: "local.test" })),
    false
  );
  assert.equal(selfEmailOriginAllowed(patchReq({ origin: "null", host: "local.test" })), false);
  assert.equal(selfEmailOriginAllowed(patchReq({ origin: "not-a-url", host: "local.test" })), false);
});

test("selfEmailOriginAllowed uses Referer when Origin is absent", function () {
  assert.equal(
    selfEmailOriginAllowed(patchReq({ referer: "http://local.test/profile", host: "local.test" })),
    true
  );
  assert.equal(
    selfEmailOriginAllowed(patchReq({ referer: "https://evil.example/hack", host: "local.test" })),
    false
  );
});

test("selfEmailOriginAllowed prefers Origin over a mismatched Referer", function () {
  assert.equal(
    selfEmailOriginAllowed(
      patchReq({
        origin: "http://local.test",
        referer: "https://evil.example/hack",
        host: "local.test",
      })
    ),
    true
  );
});
