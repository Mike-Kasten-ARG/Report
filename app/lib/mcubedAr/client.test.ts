import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { arErrorMessage, catchArError, formatArHttpError, McubedArApiError } from "./client";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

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
  assert.equal(
    catchArError(new McubedArApiError("Unpay the invoice before voiding", 409), "Could not void"),
    "Unpay the invoice before voiding"
  );
  assert.equal(
    catchArError(new McubedArApiError("Cannot change start date, cycle, or anchor day after invoices exist", 409), "Could not update template"),
    "Cannot change start date, cycle, or anchor day after invoices exist"
  );

  const boom = formatArHttpError(new McubedArApiError("relation does not exist", 500), "Failed to load bank");
  assert.equal(boom.title, "Something went wrong");
  assert.equal(boom.message, "relation does not exist");
  assert.equal(catchArError(new McubedArApiError("db down", 500), "Failed"), "Something went wrong. db down");
  assert.equal(catchArError(new McubedArApiError("network", 0), "Failed"), "Something went wrong. network");
});

test("AR admin UI has no sample-data stub after rebasing onto PR A", function () {
  const client = readFileSync(join(root, "app/lib/mcubedAr/client.ts"), "utf8");
  const workspace = readFileSync(join(root, "app/components/admin/McubedArWorkspace.tsx"), "utf8");
  assert.doesNotMatch(client, /uiStub/);
  assert.doesNotMatch(client, /sample-data|sample data/i);
  assert.doesNotMatch(workspace, /sample data/i);
  assert.doesNotMatch(workspace, /mode === ["']stub["']/);
});
