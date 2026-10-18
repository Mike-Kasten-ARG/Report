import test from "node:test";
import assert from "node:assert/strict";
import { arErrorMessage } from "./client";
import { resetMcubedArUiStub, mcubedArUiStub } from "./uiStub";

test("API {error} strings surface to the UI", function () {
  assert.equal(arErrorMessage({ error: "An invoice with this number already exists for this customer" }), "An invoice with this number already exists for this customer");
  assert.equal(arErrorMessage({ error: "  " }, "fallback"), "fallback");
  assert.equal(arErrorMessage(null, "Request failed"), "Request failed");
  assert.equal(arErrorMessage("nope", "Request failed"), "Request failed");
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
  assert.match(message, /already exists/i);
});
