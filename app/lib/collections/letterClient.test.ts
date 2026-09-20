import test from "node:test";
import assert from "node:assert/strict";
import {
  LETTERS_BLAST_EMAIL_PATH,
  STUB_LETTER_TYPES,
  assignCollectionLetters,
  buildLetterActionBody,
  buildLetterBlastBody,
  fetchLetterTypes,
  parseLetterTypesPayload,
  postCollectionLetterBlast,
  printCollectionLettersPdf,
  fetchLetterSends,
  LETTERS_SENDS_PATH,
} from "./letterClient";

test("parseLetterTypesPayload accepts locked array [{ id, name, key }]", function () {
  assert.deepEqual(
    parseLetterTypesPayload([
      { id: "reminder", name: "Reminder", key: "reminder" },
      { id: "past-due", name: "Past due", key: "past-due" },
      { id: "final-notice", name: "Final notice", key: "final-notice" },
    ]),
    [
      { id: "reminder", name: "Reminder", key: "reminder" },
      { id: "past-due", name: "Past due", key: "past-due" },
      { id: "final-notice", name: "Final notice", key: "final-notice" },
    ]
  );
});

test("parseLetterTypesPayload ignores extra master body fields (Coder 4 GET)", function () {
  assert.deepEqual(
    parseLetterTypesPayload([
      {
        id: "reminder",
        name: "Reminder",
        key: "reminder",
        body: "Live master body {invoiceId}",
        subject: "Friendly reminder — Invoice {invoiceId}",
        active: true,
      },
    ]),
    [{ id: "reminder", name: "Reminder", key: "reminder" }]
  );
});

test("parseLetterTypesPayload unwraps types/letterTypes and maps label/slug", function () {
  assert.equal(parseLetterTypesPayload({ types: [{ id: "a", label: "Past due", slug: "past-due" }] })[0].key, "past-due");
  assert.equal(parseLetterTypesPayload({ letterTypes: [{ id: "a", name: "Past due", key: "past-due" }] }).length, 1);
  assert.deepEqual(parseLetterTypesPayload(null), []);
  assert.ok(STUB_LETTER_TYPES.length >= 3);
});

test("buildLetterActionBody sends letterTypeId, key, invoiceIds, optional customerId", function () {
  const body = buildLetterActionBody(
    { id: "t1", name: "Reminder", key: "reminder" },
    ["INV-1", "INV-1", " INV-2 ", ""],
    "C100"
  );
  assert.deepEqual(body, {
    letterTypeId: "t1",
    key: "reminder",
    invoiceIds: ["INV-1", "INV-2"],
    customerId: "C100",
  });
  const multi = buildLetterActionBody({ id: "t1", name: "Reminder", key: "reminder" }, ["A"], null);
  assert.equal("customerId" in multi, false);
});

test("buildLetterActionBody keeps every selected invoice id", function () {
  const ids: string[] = [];
  for (let i = 0; i < 1157; i++) ids.push("INV-" + i);
  const body = buildLetterActionBody({ id: "reminder", name: "Reminder", key: "reminder" }, ids);
  assert.equal(body.invoiceIds.length, 1157);
  assert.equal(body.invoiceIds[0], "INV-0");
  assert.equal(body.invoiceIds[1156], "INV-1156");
});

test("fetchLetterTypes returns Unauthorized without stubbing on 401", async function () {
  async function fetcher() {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }
  const result = await fetchLetterTypes(fetcher);
  assert.equal(result.status, 401);
  assert.equal(result.error, "Unauthorized");
  assert.equal(result.stub, false);
  assert.equal(result.types.length, 0);
});

test("assignCollectionLetters returns { ok, assignmentId } and Unauthorized on 401", async function () {
  const body = { letterTypeId: "reminder", key: "reminder", invoiceIds: ["INV-1"] };
  const ok = await assignCollectionLetters(body, async function () {
    return new Response(JSON.stringify({ ok: true, assignmentId: "asg-1" }), { status: 200 });
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.assignmentId, "asg-1");
  assert.equal(ok.status, 200);

  const unauth = await assignCollectionLetters(body, async function () {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.status, 401);
  assert.equal(unauth.error, "Unauthorized");
  assert.equal(unauth.assignmentId, null);
});

test("buildLetterBlastBody is one invoice list plus optional this-send overrides", function () {
  const body = buildLetterBlastBody(
    { id: "reminder", name: "Reminder", key: "reminder" },
    ["INV-1", "INV-2"],
    { C1: "ap@acme.com" },
    true,
    [{ customerId: "C1", invoiceIds: ["INV-1"] }, { customerId: "C2", invoiceIds: ["INV-2"] }]
  );
  assert.equal(LETTERS_BLAST_EMAIL_PATH, "/api/collections/letters/blast-email");
  assert.deepEqual(body.invoiceIds, ["INV-1", "INV-2"]);
  assert.equal(body.preview, true);
  assert.deepEqual(body.overrides, { C1: "ap@acme.com" });
  assert.deepEqual(body.customers, [
    { customerId: "C1", invoiceIds: ["INV-1"] },
    { customerId: "C2", invoiceIds: ["INV-2"] },
  ]);
  assert.equal("customerId" in body, false);
});

test("postCollectionLetterBlast posts to blast-email and returns per-customer rows", async function () {
  const body = buildLetterBlastBody({ id: "reminder", name: "Reminder", key: "reminder" }, ["INV-1"]);
  const ok = await postCollectionLetterBlast(body, async function (url, init) {
    assert.equal(String(url), LETTERS_BLAST_EMAIL_PATH);
    assert.equal(init && init.method, "POST");
    return new Response(
      JSON.stringify({
        ok: true,
        preview: false,
        sent: 1,
        skipped: 0,
        errors: 0,
        rows: [{ customerId: "C1", invoiceIds: ["INV-1"], status: "sent" }],
      }),
      { status: 200 }
    );
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.result && ok.result.sent, 1);
  const unauth = await postCollectionLetterBlast(body, async function () {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.status, 401);
});

test("fetchLetterSends reads the outbound ledger", async function () {
  const ok = await fetchLetterSends({ customerId: "C1" }, async function (url) {
    assert.equal(String(url), LETTERS_SENDS_PATH + "?customerId=C1");
    return new Response(
      JSON.stringify({
        events: [{ id: "s1", customerId: "C1", recipient: "ap@acme.com", status: "mocked" }],
        sendMode: "mock",
        liveSendEnabled: false,
      }),
      { status: 200 }
    );
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.events.length, 1);
  assert.equal(ok.liveSendEnabled, false);
  const unauth = await fetchLetterSends(null, async function () {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  });
  assert.equal(unauth.status, 401);
});

test("printCollectionLettersPdf returns application/pdf via fetch→blob", async function () {
  const body = { letterTypeId: "past-due", key: "past-due", invoiceIds: ["INV-1"] };
  const printed = await printCollectionLettersPdf(body, async function () {
    return new Response(new Uint8Array([37, 80, 68, 70]), {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": 'attachment; filename="collection-letter.pdf"',
      },
    });
  });
  assert.equal(printed.ok, true);
  if (!printed.ok) throw new Error("expected pdf");
  assert.equal(printed.kind, "pdf");
  if (printed.kind !== "pdf") throw new Error("expected blob");
  assert.equal(printed.filename, "collection-letter.pdf");
  assert.ok(printed.blob.size > 0);

  const unauth = await printCollectionLettersPdf(body, async function () {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  });
  assert.equal(unauth.ok, false);
  if (unauth.ok) throw new Error("expected 401");
  assert.equal(unauth.status, 401);
  assert.equal(unauth.error, "Unauthorized");
});
