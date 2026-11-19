import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { crmFollowUpNotFound } from "../../../../lib/crm/followUpComplete";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../../../lib/http/internalError";

const applyBox: { impl: (opts: unknown) => Promise<unknown> } = {
  impl: async function () {
    throw new Error("apply not stubbed");
  },
};

mock.module(new URL("../../../../lib/crm/activityAuth.ts", import.meta.url).href, {
  namedExports: {
    requireCrmActivityApi: async function () {
      return {
        ok: true,
        tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
        userId: "u1",
        username: "mike",
        isMaster: false,
        scope: { role: "salesperson", salesmanKeys: ["H"], customerNums: ["1001"] },
      };
    },
    crmActivityTenantId: async function () {
      return "57baba9b-11f3-4fb2-af43-a0354a48421b";
    },
  },
});

mock.module(new URL("../../../../lib/crm/followUpCompleteStore.ts", import.meta.url).href, {
  namedExports: {
    applyCrmFollowUpWrite: function (opts: unknown) {
      return applyBox.impl(opts);
    },
  },
});

mock.module(new URL("../../../../lib/demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
    demoPayload: async function (data: unknown) {
      return data;
    },
  },
});

let POST: (request: Request) => Promise<Response>;

before(async function () {
  POST = (await import("./route.ts")).POST;
});

function completeRequest(body: unknown) {
  return new Request("http://local.test/api/crm/follow-ups/complete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("complete route returns 400 for a parse error", async function () {
  const res = await POST(completeRequest({ note: "no ids" }));
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, "activityId or opportunityId is required");
});

test("complete route returns 404 for a typed not-found error", async function () {
  applyBox.impl = async function () {
    throw crmFollowUpNotFound();
  };
  const res = await POST(completeRequest({ activityId: "act-1", accountId: "1001" }));
  const body = await res.json();
  assert.equal(res.status, 404);
  assert.equal(body.error, "Follow-up not found");
});

test("complete route returns 500 for a database error — including old 400/404 phrases", async function () {
  async function assertGeneric500(res: Response, leak: string) {
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(JSON.stringify(body).indexOf(leak) < 0, true);
  }
  applyBox.impl = async function () {
    throw new Error("Activity not found");
  };
  await assertGeneric500(await POST(completeRequest({ activityId: "act-1" })), "Activity not found");

  applyBox.impl = async function () {
    throw new Error("column opportunityId does not exist");
  };
  await assertGeneric500(await POST(completeRequest({ activityId: "act-1" })), "opportunityId");

  applyBox.impl = async function () {
    throw new Error("Activity does not belong to this opportunity");
  };
  await assertGeneric500(
    await POST(completeRequest({ activityId: "act-1" })),
    "does not belong"
  );
});
