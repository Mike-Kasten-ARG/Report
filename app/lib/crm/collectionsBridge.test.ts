import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { crmCollectionsCustomerId } from "./collectionsBridge";

test("invoice customer id is cust_num / inform_customer_id, never nteCustomerId", function () {
  assert.equal(crmCollectionsCustomerId({ informCustomerId: "1001", accountNumber: "A-9" }), "1001");
  assert.equal(crmCollectionsCustomerId({ informCustomerId: "", accountNumber: "C9" }), "C9");
  assert.equal(crmCollectionsCustomerId({ informCustomerId: "Unknown" }), "");
  assert.equal(crmCollectionsCustomerId({ informCustomerId: "  " }), "");
  assert.equal(crmCollectionsCustomerId("1001"), "1001");
  assert.equal(crmCollectionsCustomerId(null), "");
});

function walkTsFiles(dir: string, out: string[]) {
  const names = readdirSync(dir);
  for (let i = 0; i < names.length; i++) {
    const full = join(dir, names[i]);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkTsFiles(full, out);
      continue;
    }
    if (/\.(tsx|ts)$/.test(names[i])) out.push(full);
  }
}

test("CRM routes do not mount Collections chrome (PTP, logo upload, Aging/Letters/Task List)", function () {
  const root = process.cwd();
  const files: string[] = [];
  walkTsFiles(join(root, "app/crm"), files);
  walkTsFiles(join(root, "app/components/crm"), files);

  let blob = "";
  for (let i = 0; i < files.length; i++) blob += readFileSync(files[i], "utf8") + "\n";

  assert.doesNotMatch(blob, /AccountCollectionsBridge/);
  assert.doesNotMatch(blob, /CustomerLogoUploader/);
  assert.doesNotMatch(blob, /loadCrmCollectionsPtp/);
  assert.doesNotMatch(blob, /crm-collections-heading|crm-collections-ptp/);
  assert.doesNotMatch(blob, /data-collections-link/);
  assert.doesNotMatch(blob, /Open PTP/);
  assert.doesNotMatch(blob, /Optional artwork/);
  assert.doesNotMatch(blob, /\/collections\/(homepage|letters|task-list|letterhead)/);
  assert.doesNotMatch(blob, /href=\{agingHref\}|href=\{lettersHref\}|href=\{taskListHref\}/);

  const accountPage = readFileSync(join(root, "app/crm/accounts/[id]/page.tsx"), "utf8");
  assert.match(accountPage, /CustomerVarianceSection/);
  assert.match(accountPage, /crmCollectionsCustomerId/);
  assert.doesNotMatch(accountPage, /AccountCollectionsBridge|CustomerLogoUploader|Open PTP/);
});
