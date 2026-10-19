import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { PATCH } from "./[id]/route";

afterEach(function () {
  setSessionAuthForTests(null);
});

test("non-master PATCH tenant is 403", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "user-1",
        username: "pat",
        isMaster: false,
      },
    };
  });
  const res = await PATCH(
    new Request("http://local.test/api/admin/tenants/ss", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nope" }),
    }),
    { params: { id: "33333333-3333-3333-3333-333333333333" } }
  );
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.equal(data.error, "Master only");
});

test("unauthenticated PATCH tenant is 401", async function () {
  setSessionAuthForTests(async function () {
    return { user: undefined };
  });
  const res = await PATCH(
    new Request("http://local.test/api/admin/tenants/ss", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: "ss2" }),
    }),
    { params: { id: "33333333-3333-3333-3333-333333333333" } }
  );
  assert.equal(res.status, 401);
});
