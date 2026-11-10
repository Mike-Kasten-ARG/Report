import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canAccessBiSendToMe,
  canAccessCollectionsSendToMe,
  canAccessCrmSendToMe,
  sendToMeDemoBlocked,
} from "./access";

test("Demo Mode and force_demo users are blocked from Send to me", function () {
  assert.equal(sendToMeDemoBlocked({ forceDemo: true, username: "pat" }), true);
  assert.equal(sendToMeDemoBlocked({ force_demo: true, username: "pat" }), true);
  assert.equal(sendToMeDemoBlocked({ isMaster: true, demoMode: true, username: "master" }), true);
  assert.equal(sendToMeDemoBlocked({ isMaster: false, username: "pat" }), false);
});

test("BI-only user cannot send on the CRM surface", async function () {
  const biOnly = {
    userId: "user-1",
    username: "pat",
    isMaster: false,
    forceDemo: false,
    allowedProducts: ["bi"],
    allowedTabs: ["ask-mike"],
  };
  assert.equal(canAccessBiSendToMe(biOnly), true);
  assert.equal(canAccessCollectionsSendToMe(biOnly), false);
  assert.equal(await canAccessCrmSendToMe({ user: biOnly, tenant: null }), false);
});
