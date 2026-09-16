import test from "node:test";
import assert from "node:assert/strict";
import { customer360Href } from "../mikes360/customerHref";
import { fetchLetterCustomers, groupInvoicesByCustomer, parseLetterInvoicesPayload } from "./invoiceShape";

test("groupInvoicesByCustomer sorts by open balance", function () {
  const grouped = groupInvoicesByCustomer([
    {
      id: "1",
      invoiceNum: "1",
      customerId: "a",
      customerName: "Acme",
      branch: "",
      dueDate: null,
      invoiceDate: null,
      balance: 10,
      bucket: "0-30",
      daysPastDue: 1,
      status: "Open",
    },
    {
      id: "2",
      invoiceNum: "2",
      customerId: "b",
      customerName: "Beta",
      branch: "",
      dueDate: null,
      invoiceDate: null,
      balance: 50,
      bucket: "90-120",
      daysPastDue: 100,
      status: "Overdue",
    },
    {
      id: "3",
      invoiceNum: "3",
      customerId: "a",
      customerName: "Acme",
      branch: "",
      dueDate: null,
      invoiceDate: null,
      balance: 5,
      bucket: "0-30",
      daysPastDue: 2,
      status: "Open",
    },
  ]);
  assert.equal(grouped[0].id, "b");
  assert.equal(customer360Href({ customerId: grouped[0].id }), "/mikes-360/customer?customer=b");
  assert.equal(grouped[1].id, "a");
  assert.equal(grouped[1].invoices.length, 2);
  assert.equal(grouped[1].balance, 15);
});

test("parseLetterInvoicesPayload accepts Coder 1 customer→invoices and flat invoices", function () {
  const nested = parseLetterInvoicesPayload(
    {
      bucket: "90-120",
      customers: [
        {
          id: "C1",
          name: "Acme",
          invoices: [{ id: "INV-9", invoiceNum: "INV-9", balance: 12 }],
        },
      ],
    },
    null
  );
  assert.equal(nested.bucket, "90-120");
  assert.equal(nested.customers[0].invoices[0].id, "INV-9");

  const flat = parseLetterInvoicesPayload(
    {
      invoices: [
        { invoice_num: "100", cust_num: "C2", customer: "Beta", balance: 3, bucket: "0-30" },
      ],
    },
    "0-30"
  );
  assert.equal(flat.customers[0].id, "C2");
  assert.equal(flat.invoiceCount, 1);
});

test("fetchLetterCustomers returns Unauthorized without continuing on 401", async function () {
  const calls: string[] = [];
  async function fetcher(input: RequestInfo | URL) {
    calls.push(String(input));
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }
  const data = await fetchLetterCustomers("0-30", fetcher);
  assert.equal(data.status, 401);
  assert.equal(data.error, "Unauthorized");
  assert.equal(data.customers.length, 0);
  assert.equal(calls.length, 1);
});

test("parseLetterInvoicesPayload keeps lite core invoiceCount when stubs are present", function () {
  const core = parseLetterInvoicesPayload(
    {
      partial: "core",
      bucket: "0-30",
      customers: [
        {
          id: "C1",
          name: "Acme",
          invoiceCount: 4,
          balance: 80,
          invoices: [{ id: "C1:lite", invoiceNum: "", bucket: "0-30", daysPastDue: 12, balance: 80 }],
        },
      ],
    },
    "0-30"
  );
  assert.equal(core.partial, "core");
  assert.equal(core.customers[0].invoiceCount, 4);
  assert.equal(core.invoiceCount, 4);
  assert.equal(core.customers[0].invoices[0].bucket, "0-30");
});

test("fetchLetterCustomers core hits letters invoices only", async function () {
  const calls: string[] = [];
  async function fetcher(input: RequestInfo | URL) {
    calls.push(String(input));
    return new Response(
      JSON.stringify({
        partial: "core",
        customers: [{ id: "C1", name: "Acme", invoiceCount: 2, balance: 9, invoices: [] }],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  }
  const data = await fetchLetterCustomers("0-30", fetcher, { mode: "core" });
  assert.equal(data.error, null);
  assert.equal(data.customers[0].id, "C1");
  assert.equal(data.invoiceCount, 2);
  assert.deepEqual(calls, ["/api/collections/letters/invoices?bucket=0-30&core=1"]);
});

test("fetchLetterCustomers prefers Coder 1 aging invoices then falls back", async function () {
  const calls: string[] = [];
  async function fetcher(input: RequestInfo | URL) {
    const url = String(input);
    calls.push(url);
    if (url.indexOf("/api/collections/aging/invoices") >= 0) {
      return new Response(
        JSON.stringify({
          customers: [{ id: "C1", name: "Acme", invoices: [{ id: "9", invoiceNum: "9", balance: 1 }] }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response("no", { status: 404 });
  }
  const data = await fetchLetterCustomers("90-120", fetcher);
  assert.equal(data.error, null);
  assert.equal(data.customers[0].id, "C1");
  assert.equal(calls[0].indexOf("bucket=90-120") >= 0, true);
});

