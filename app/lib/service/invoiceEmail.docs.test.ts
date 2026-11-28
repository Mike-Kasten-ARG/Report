import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

test("nightly cron is documented, vercel.json is unchanged", function () {
  const route = readFileSync(join(root, "app/api/cron/service-invoice-erp-email/route.ts"), "utf8");
  assert.match(route, /"path": "\/api\/cron\/service-invoice-erp-email"/);
  assert.match(route, /"schedule": "15 6 \* \* \*"/);
  assert.match(route, /06:15 UTC \(1:15 AM ET\)/);
  assert.match(route, /status: 500/);
  const vercel = readFileSync(join(root, "vercel.json"), "utf8");
  assert.doesNotMatch(vercel, /service-invoice-erp-email/);
});

test("Email invoice UI says email isn't configured when the key is missing", function () {
  const ui = readFileSync(join(root, "app/components/service/invoices/EmailInvoice.tsx"), "utf8");
  assert.match(ui, /Email isn't configured/);
  assert.match(ui, /Email invoice/);
  assert.match(ui, /Review the To address/);
});
