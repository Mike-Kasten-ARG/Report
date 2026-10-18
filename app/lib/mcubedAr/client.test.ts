import test from "node:test";
import assert from "node:assert/strict";
import { arErrorMessage, catchArError, formatArHttpError, McubedArApiError } from "./client";
import { resetMcubedArUiStub, mcubedArUiStub } from "./uiStub";

test("API {error} strings surface to the UI", function () {
  assert.equal(
    arErrorMessage({ error: "Duplicate external invoice number for this customer" }),
    "Duplicate external invoice number for this customer"
  );
  assert.equal(arErrorMessage({ error: "  " }, "fallback"), "fallback");
  assert.equal(arErrorMessage(null, "Request failed"), "Request failed");
  assert.equal(arErrorMessage("nope", "Request failed"), "Request failed");
});

test("formatArHttpError maps 404 / 409 / 500 from {error} statuses", function () {
  const notFound = formatArHttpError(new McubedArApiError("Invoice not found", 404));
  assert.equal(notFound.title, "Not found");
  assert.equal(notFound.message, "Not found");
  assert.equal(catchArError(new McubedArApiError("Template not found", 404), "Failed"), "Not found");

  const conflict = formatArHttpError(new McubedArApiError("Invoice is not open", 409), "Could not mark paid");
  assert.equal(conflict.message, "Invoice is not open");
  assert.equal(catchArError(new McubedArApiError("Unpay the invoice before voiding", 409), "Could not void"), "Unpay the invoice before voiding");

  const boom = formatArHttpError(new McubedArApiError("relation does not exist", 500), "Failed to load bank");
  assert.equal(boom.title, "Something went wrong");
  assert.equal(boom.message, "relation does not exist");
  assert.equal(catchArError(new McubedArApiError("db down", 500), "Failed"), "Something went wrong. db down");
  assert.equal(catchArError(new McubedArApiError("network", 0), "Failed"), "Something went wrong. network");
});

test("UI stub records invoices and returns 409 on duplicate external Inv #", function () {
  resetMcubedArUiStub();
  const first = mcubedArUiStub.createInvoice({
    customerName: "Acme Distributing",
    externalInvNo: "7777",
    amountCents: 1000,
    invoiceDate: "2026-10-18",
  });
  assert.equal(first.invoice.displayNumber, "7777");
  assert.equal(first.invoice.source, "manual");
  assert.equal(first.invoice.customerKey, "n:acme distributing");
  let code = 0;
  let message = "";
  try {
    mcubedArUiStub.createInvoice({
      customerName: "Acme Distributing",
      externalInvNo: "7777",
      amountCents: 2000,
      invoiceDate: "2026-10-18",
    });
  } catch (err) {
    const rec = err as { message?: string; status?: number };
    code = rec.status || 0;
    message = String(rec.message || "");
  }
  assert.equal(code, 409);
  assert.equal(message, "Duplicate external invoice number for this customer");
});

test("UI stub 409s mark-paid / undo / void state conflicts and unknown ids 404", function () {
  resetMcubedArUiStub();
  const created = mcubedArUiStub.createInvoice({
    customerName: "Acme Distributing",
    externalInvNo: "8888",
    amountCents: 1000,
    invoiceDate: "2026-10-18",
  });
  mcubedArUiStub.markPaid(created.invoice.id, "2026-10-18");
  let paidAgain = "";
  try {
    mcubedArUiStub.markPaid(created.invoice.id, "2026-10-18");
  } catch (err) {
    paidAgain = String((err as { message?: string }).message || "");
    assert.equal((err as { status?: number }).status, 409);
  }
  assert.equal(paidAgain, "Invoice is not open");

  let voidPaid = "";
  try {
    mcubedArUiStub.voidInvoice(created.invoice.id, "oops");
  } catch (err) {
    voidPaid = String((err as { message?: string }).message || "");
    assert.equal((err as { status?: number }).status, 409);
  }
  assert.equal(voidPaid, "Unpay the invoice before voiding");

  mcubedArUiStub.undoPaid(created.invoice.id);
  let undoOpen = "";
  try {
    mcubedArUiStub.undoPaid(created.invoice.id);
  } catch (err) {
    undoOpen = String((err as { message?: string }).message || "");
    assert.equal((err as { status?: number }).status, 409);
  }
  assert.equal(undoOpen, "Invoice is not paid");

  let missing = 0;
  try {
    mcubedArUiStub.markPaid("not-a-real-id");
  } catch (err) {
    missing = (err as { status?: number }).status || 0;
  }
  assert.equal(missing, 404);
});

test("UI stub 409s schedule edits on a template that already has invoices", function () {
  resetMcubedArUiStub();
  const rows = mcubedArUiStub.templates().rows;
  const withInvoices = rows.filter(function (row) {
    return row.lastInvoice;
  })[0];
  assert.ok(withInvoices);
  let code = 0;
  let message = "";
  try {
    mcubedArUiStub.patchTemplate(withInvoices.id, { cycle: withInvoices.cycle === "monthly" ? "quarterly" : "monthly" });
  } catch (err) {
    const rec = err as { message?: string; status?: number };
    code = rec.status || 0;
    message = String(rec.message || "");
  }
  assert.equal(code, 409);
  assert.match(message, /already has invoices/i);

  const amountOk = mcubedArUiStub.patchTemplate(withInvoices.id, { amountCents: withInvoices.amountCents + 100 });
  assert.equal(amountOk.template.amountCents, withInvoices.amountCents + 100);

  const noInvoices = rows.filter(function (row) {
    return !row.lastInvoice;
  })[0];
  assert.ok(noInvoices);
  const cycled = mcubedArUiStub.patchTemplate(noInvoices.id, { cycle: "quarterly", startDate: "2026-12-01" });
  assert.equal(cycled.template.cycle, "quarterly");
  assert.equal(cycled.template.startDate, "2026-12-01");
  assert.equal(cycled.template.anchorDay, 1);
});
