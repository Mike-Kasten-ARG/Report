import assert from "node:assert/strict";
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
