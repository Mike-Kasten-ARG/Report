import test from "node:test";
import assert from "node:assert/strict";
import { masterPageDenyHref } from "./requireMasterPage";

test("masterPageDenyHref matches Master Settings redirects", function () {
  assert.equal(masterPageDenyHref(null), "/login");
  assert.equal(masterPageDenyHref(undefined), "/login");
  assert.equal(masterPageDenyHref({}), "/login");
  assert.equal(masterPageDenyHref({ isMaster: true }), "/login");
  assert.equal(masterPageDenyHref({ username: "pat", isMaster: false }), "/");
  assert.equal(masterPageDenyHref({ userId: "u1", isMaster: false }), "/");
  assert.equal(masterPageDenyHref({ userId: "u1", is_master: false }), "/");
  assert.equal(masterPageDenyHref({ userId: "u1", isMaster: true }), null);
  assert.equal(masterPageDenyHref({ username: "pat", is_master: true }), null);
});
