import assert from "node:assert/strict";
import { afterEach, before, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { USER_EMAIL_MAX } from "../../../lib/auth/userEmail";

const TARGET_USER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

let PATCH: typeof import("./[id]/route").PATCH;
let POST: typeof import("./route").POST;

before(async function () {
  ({ PATCH } = await import("./[id]/route"));
  ({ POST } = await import("./route"));
});

afterEach(function () {
  setSessionAuthForTests(null);
});

function jsonRequest(url: string, method: string, body: unknown) {
  return new Request(url, {
    method: method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function asMaster() {
  setSessionAuthForTests(async function () {
    return { user: { userId: "master-1", username: "master", isMaster: true } };
  });
}

test("PATCH /api/admin/users/:id rejects an invalid email with 400", async function () {
  asMaster();
  const res = await PATCH(jsonRequest("http://local.test/api/admin/users/" + TARGET_USER, "PATCH", { email: "not-an-email" }), {
    params: { id: TARGET_USER },
  });
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.error, "Invalid email");
});

test("PATCH /api/admin/users/:id rejects an email longer than 254 with 400", async function () {
  asMaster();
  const atDomain = "@example.com";
  const tooLong = "a".repeat(USER_EMAIL_MAX - atDomain.length + 1) + atDomain;
  const res = await PATCH(jsonRequest("http://local.test/api/admin/users/" + TARGET_USER, "PATCH", { email: tooLong }), {
    params: { id: TARGET_USER },
  });
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.error, "Invalid email");
});

test("POST /api/admin/users rejects an invalid email with 400", async function () {
  asMaster();
  const res = await POST(
    jsonRequest("http://local.test/api/admin/users", "POST", {
      username: "pat",
      password: "secret",
      email: "missing-at.example.com",
    })
  );
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.error, "Invalid email");
});

test("tenant admin email writes are Master-only 403", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        username: "admin",
        isMaster: false,
      },
    };
  });
  const res = await PATCH(
    jsonRequest("http://local.test/api/admin/users/" + TARGET_USER, "PATCH", { email: "pat@example.com" }),
    { params: { id: TARGET_USER } }
  );
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.equal(data.error, "Master only");
});
