#!/usr/bin/env node
/**
 * Guard mutants for AskMike Service D. Restores sources after each mutant.
 * EPM 30-mutant single-guard set (S1–S28 + S1b + S29) plus S28b, S30–S34. Kills must be
 * assertion/behavior, not 42P18. Tenant mutants keep $1 referenced.
 * Local only — never run against a live DB. Baseline red fails the run.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const tsxCli = require.resolve("tsx/cli");

const FILES = {
  estimates: join(root, "app/lib/service/estimatesStore.ts"),
  invoices: join(root, "app/lib/service/invoicesStore.ts"),
  invoiceEmail: join(root, "app/lib/service/invoiceEmail.ts"),
  dView: join(root, "app/lib/service/dView.ts"),
  dPresent: join(root, "app/lib/service/dPresent.ts"),
  dWrite: join(root, "app/api/service/_d.ts"),
  dSql: join(root, "app/lib/service/dSql.ts"),
};

const originals = {};
for (const key of Object.keys(FILES)) originals[key] = readFileSync(FILES[key], "utf8");

function restore() {
  for (const key of Object.keys(FILES)) writeFileSync(FILES[key], originals[key]);
}

function patch(key, find, replace, label) {
  const src = originals[key];
  if (!src.includes(find)) throw new Error(label + ": needle not found in " + key);
  writeFileSync(FILES[key], src.split(find).join(replace));
}

const tests = [
  "app/lib/service/estimatesStore.test.ts",
  "app/lib/service/invoicesStore.test.ts",
  "app/lib/service/pricing.d.test.ts",
  "app/lib/service/dPresent.test.ts",
  "app/lib/service/dGuards.test.ts",
  "app/lib/service/dContrast.test.ts",
  "app/api/service/estimates/route.test.ts",
  "app/components/service/jobTabs.loading.test.ts",
  "app/lib/service/invoiceEmail.test.ts",
  "app/lib/service/invoiceCsv.test.ts",
];

function runTests() {
  const result = spawnSync(
    process.execPath,
    [tsxCli, "--test", "--test-timeout=120000", "--test-force-exit", "--experimental-test-module-mocks"].concat(tests),
    { cwd: root, encoding: "utf8", env: { ...process.env, TZ: "UTC" } }
  );
  const out = (result.stdout || "") + (result.stderr || "");
  const failMatch = out.match(/info fail (\d+)/) || out.match(/fail (\d+)/);
  const failCount = failMatch ? Number(failMatch[1]) : 0;
  const failed = result.status !== 0 || failCount > 0;
  return { failed: failed, failCount: failCount, out: out.split("\n").slice(-8).join(" | ") };
}

const mutants = [
  {
    id: "S1",
    name: "present CTE status",
    apply: function () {
      patch(
        "estimates",
        "AND est.status = 'draft' AND est.deleted_at IS NULL AND est.updated_at = $3::timestamptz",
        "AND est.status IN ('draft','presented') AND est.deleted_at IS NULL AND est.updated_at = $3::timestamptz",
        "S1"
      );
    },
  },
  {
    id: "S1b",
    name: "present updated_at CAS",
    apply: function () {
      patch(
        "estimates",
        "AND est.status = 'draft' AND est.deleted_at IS NULL AND est.updated_at = $3::timestamptz",
        "AND est.status = 'draft' AND est.deleted_at IS NULL AND $3::timestamptz IS NOT NULL",
        "S1b"
      );
    },
  },
  {
    id: "S2",
    name: "revise CTE",
    apply: function () {
      patch(
        "estimates",
        "AND est.id = $2::uuid AND est.status = 'presented' AND est.deleted_at IS NULL",
        "AND est.id = $2::uuid AND est.status = 'draft' AND est.deleted_at IS NULL",
        "S2"
      );
    },
  },
  {
    id: "S3",
    name: "sign declined JS throw off",
    apply: function () {
      patch(
        "estimates",
        "if (status === \"declined\") throw serviceClientError(400, \"Cannot sign a declined estimate\");",
        "",
        "S3"
      );
    },
  },
  {
    id: "S4",
    name: "sign snapped_at",
    apply: function () {
      patch(
        "estimates",
        "AND o.snapped_at = $6::timestamptz AND o.snap_total = $7::numeric",
        "AND $6::timestamptz IS NOT NULL AND o.snap_total = $7::numeric",
        "S4"
      );
    },
  },
  {
    id: "S5",
    name: "sign sold CAS off",
    apply: function () {
      patch(
        "estimates",
        "if (String(again[0].sold_option_id || \"\") === optionId && text(again[0].signed_by) === signedBy) {\n      return getEstimate(tenantId, id);\n    }\n    throw serviceClientError(409, \"Estimate was updated by another request\");",
        "return getEstimate(tenantId, id);",
        "S5"
      );
    },
  },
  {
    id: "S6",
    name: "sign agreed checkbox off",
    apply: function () {
      patch("estimates", "if (!input.agreed) throw serviceClientError(400, \"Approval checkbox is required\");", "", "S6");
    },
  },
  {
    id: "S7",
    name: "option belongs to URL estimate off",
    apply: function () {
      patch(
        "estimates",
        "WHERE o.id = $3::uuid AND o.estimate_id = e.id AND o.tenant_id = e.tenant_id",
        "WHERE o.id = $3::uuid AND o.tenant_id = e.tenant_id",
        "S7"
      );
    },
  },
  {
    id: "S8",
    name: "sign from draft: status presented -> draft (keep EXISTS)",
    apply: function () {
      patch(
        "estimates",
        "AND e.id = $2::uuid AND e.status = 'presented' AND e.sold_option_id IS NULL AND e.deleted_at IS NULL",
        "AND e.id = $2::uuid AND e.status = 'draft' AND e.sold_option_id IS NULL AND e.deleted_at IS NULL",
        "S8"
      );
    },
  },
  {
    id: "S9",
    name: "setLineParts draft gate",
    apply: function () {
      patch(
        "estimates",
        "AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:setLineParts",
        "AND e.deleted_at IS NULL -- lock:setLineParts",
        "S9"
      );
    },
  },
  {
    id: "S10",
    name: "pricesAreSnapped always false",
    apply: function () {
      patch(
        "dView",
        "if (snappedAt) return true;\n  return status === \"presented\" || status === \"sold\";",
        "return false;",
        "S10"
      );
    },
  },
  {
    id: "S11",
    name: "getEstimate tenant predicate off (keep $1 bind)",
    apply: function () {
      patch(
        "estimates",
        "JOIN public.service_locations loc ON loc.id = j.location_id AND loc.tenant_id = e.tenant_id\\n WHERE \" + serviceTenantSql(\"e\", \"$1\") + \" AND e.id = $2::uuid AND e.deleted_at IS NULL\\n LIMIT 1\", [tenantId, id]",
        "JOIN public.service_locations loc ON loc.id = j.location_id AND loc.tenant_id = e.tenant_id\\n WHERE $1::uuid IS NOT NULL AND e.id = $2::uuid AND e.deleted_at IS NULL\\n LIMIT 1\", [tenantId, id]",
        "S11"
      );
    },
  },
  {
    id: "S12",
    name: "last-option delete allowed",
    apply: function () {
      patch("estimates", "if (countRows.length === 1) throw serviceClientError(400, \"Cannot delete the last option\");", "", "S12");
    },
  },
  {
    id: "S13",
    name: "deleteOption draft gate",
    apply: function () {
      patch(
        "estimates",
        "AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:deleteOption",
        "AND e.deleted_at IS NULL -- lock:deleteOption",
        "S13"
      );
    },
  },
  {
    id: "S14",
    name: "invoice not-sold JS off",
    apply: function () {
      patch(
        "invoices",
        "if (text(header[0].status) !== \"sold\" || !header[0].sold_option_id) {\n    throw serviceClientError(400, \"Estimate is not sold\");\n  }",
        "",
        "S14"
      );
    },
  },
  {
    id: "S15",
    name: "invoice existing-row return becomes 409",
    apply: function () {
      patch(
        "invoices",
        "if (existing[0]) return { invoice: await getInvoice(tenantId, String(existing[0].id)), existing: true };",
        "if (existing[0]) throw serviceClientError(409, \"Invoice already exists\");",
        "S15"
      );
    },
  },
  {
    id: "S16",
    name: "updateLine CTE draft gate",
    apply: function () {
      patch(
        "estimates",
        "AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:updateLine",
        "AND e.deleted_at IS NULL -- lock:updateLine",
        "S16"
      );
    },
  },
  {
    id: "S17",
    name: "updateLine URL join",
    apply: function () {
      patch(
        "estimates",
        "AND o.estimate_id = p.id AND o.tenant_id = p.tenant_id -- url:updateLine",
        "AND o.tenant_id = p.tenant_id -- url:updateLine",
        "S17"
      );
    },
  },
  {
    id: "S18",
    name: "invoice job status update off",
    apply: function () {
      patch(
        "invoices",
        "SET status = CASE WHEN prev.status IN ('scheduled','dispatched','working','done') THEN 'invoiced' ELSE prev.status END -- lock:invoice-job-flip\\n, updated_at = clock_timestamp()",
        "SET updated_at = clock_timestamp()",
        "S18"
      );
    },
  },
  {
    id: "S19",
    name: "payment overpay SQL off (keep $3 bind)",
    apply: function () {
      patch(
        "invoices",
        "AND i.paid_total + $3::numeric <= i.total\\n AND i.paid_total + $3::numeric >= 0",
        "AND $3::numeric IS NOT NULL",
        "S19"
      );
    },
  },
  {
    id: "S20",
    name: "payment void invoice allowed",
    apply: function () {
      patch("invoices", "AND i.status <> 'void' AND i.voided_at IS NULL", "AND $3::numeric IS NOT NULL", "S20");
    },
  },
  {
    id: "S21",
    name: "invoice-lock tenant predicate off (keep $1 bind)",
    apply: function () {
      patch(
        "invoices",
        "LEFT JOIN public.service_estimate_options o ON o.id = e.sold_option_id AND o.tenant_id = e.tenant_id\\n WHERE \" +\n      serviceTenantSql(\"e\", \"$1\") +\n      \" AND e.id = $2::uuid AND e.deleted_at IS NULL\\n LIMIT 1",
        "LEFT JOIN public.service_estimate_options o ON o.id = e.sold_option_id AND o.tenant_id = e.tenant_id\\n WHERE $1::uuid IS NOT NULL AND e.id = $2::uuid AND e.deleted_at IS NULL\\n LIMIT 1",
        "S21"
      );
    },
  },
  {
    id: "S22",
    name: "dPresent draft->POST present gate off",
    apply: function () {
      patch("dPresent", "if (estimate.status !== \"draft\") {", "if (false) {", "S22");
    },
  },
  {
    id: "S23",
    name: "listInvoices tenant predicate off (keep $1 bind)",
    apply: function () {
      let src = originals.invoices;
      const a = "WHERE \" +\n          serviceTenantSql(\"i\", \"$1\") +\n          \" AND i.voided_at IS NULL\\n ORDER BY i.number DESC\",";
      const b = "WHERE \" +\n          serviceTenantSql(\"i\", \"$1\") +\n          \" AND i.job_id = $2::uuid AND i.voided_at IS NULL\\n ORDER BY i.number DESC\",";
      if (!src.includes(a) || !src.includes(b)) throw new Error("S23: needle not found in invoices");
      src = src.split(a).join("WHERE $1::uuid IS NOT NULL AND i.voided_at IS NULL\\n ORDER BY i.number DESC\",");
      src = src.split(b).join("WHERE $1::uuid IS NOT NULL AND i.job_id = $2::uuid AND i.voided_at IS NULL\\n ORDER BY i.number DESC\",");
      writeFileSync(FILES.invoices, src);
    },
  },
  {
    id: "S24",
    name: "payment tenant predicate off (keep $1 bind)",
    apply: function () {
      patch(
        "invoices",
        "updated_at = now()\\n WHERE \" +\n      serviceTenantSql(\"i\", \"$1\") +\n      \" AND i.id = $2::uuid AND i.status <> 'void'",
        "updated_at = now()\\n WHERE $1::uuid IS NOT NULL AND i.id = $2::uuid AND i.status <> 'void'",
        "S24"
      );
    },
  },
  {
    id: "S25",
    name: "deleteLine parent bump",
    apply: function () {
      patch(
        "estimates",
        "AND e.status = 'draft' AND e.deleted_at IS NULL -- lock:deleteLine",
        "AND e.deleted_at IS NULL -- lock:deleteLine",
        "S25"
      );
    },
  },
  {
    id: "S26",
    name: "snapshot uses live price after sign",
    apply: function () {
      patch("estimates", "useSnap && lineRows[i].snap_price != null", "false", "S26");
    },
  },
  {
    id: "S27",
    name: "statusFromPaid paid threshold off",
    apply: function () {
      patch("invoices", "WHEN i.paid_total + $3::numeric >= i.total THEN 'paid'", "WHEN false THEN 'paid'", "S27");
    },
  },
  {
    id: "S28",
    name: "N7 invoice-job parent-lock status gate",
    apply: function () {
      patch(
        "invoices",
        "AND prev.status IN ('scheduled','dispatched','working','done','canceled','invoiced') -- lock:invoice-job",
        "AND prev.status IS NOT NULL -- lock:invoice-job",
        "S28"
      );
    },
  },
  {
    id: "S28b",
    name: "joblock old-status RETURNING",
    apply: function () {
      patch(
        "invoices",
        "RETURNING j.id, j.tenant_id, prev.status AS from_value, j.status AS to_value",
        "RETURNING j.id, j.tenant_id, j.status AS from_value, j.status AS to_value",
        "S28b"
      );
    },
  },
  {
    id: "S29",
    name: "invoice CAS updated_at off (keep $3 bind)",
    apply: function () {
      patch(
        "invoices",
        "AND e.status = 'sold' AND e.deleted_at IS NULL AND e.updated_at = $3::timestamptz",
        "AND e.status = 'sold' AND e.deleted_at IS NULL AND $3::timestamptz IS NOT NULL",
        "S29"
      );
    },
  },
  {
    id: "S30",
    name: "N4 canceled job flip gate",
    apply: function () {
      patch(
        "invoices",
        "THEN 'invoiced' ELSE prev.status END -- lock:invoice-job-flip",
        "THEN 'invoiced' ELSE 'invoiced' END -- lock:invoice-job-flip",
        "S30"
      );
    },
  },
  {
    id: "S31",
    name: "N-E1 invoice email NOT EXISTS window",
    apply: function () {
      patch(
        "invoiceEmail",
        "FROM lock\\n JOIN public.service_invoices inv_own ON inv_own.id = $2::uuid AND inv_own.tenant_id = $1::uuid -- lock:invoice-email-tenant\\n WHERE NOT EXISTS (\\n SELECT 1 FROM public.service_notifications n\\n WHERE ",
        "FROM lock\\n JOIN public.service_invoices inv_own ON inv_own.id = $2::uuid AND inv_own.tenant_id = $1::uuid -- lock:invoice-email-tenant\\n WHERE true OR NOT EXISTS (\\n SELECT 1 FROM public.service_notifications n\\n WHERE ",
        "S31"
      );
    },
  },
  {
    id: "S32",
    name: "N-E2 queued claim reclaim (warn-only)",
    apply: function () {
      patch(
        "invoiceEmail",
        "return null; // lock:nightly-stale-no-reclaim",
        "return String(existing[0].id); // lock:nightly-stale-no-reclaim",
        "S32"
      );
    },
  },
  {
    id: "S33",
    name: "N-E2 finish tenant and queued-status guard",
    apply: function () {
      patch(
        "invoiceEmail",
        "WHERE id = $1::uuid AND tenant_id = $4::uuid AND status = 'queued' -- lock:nightly-finish",
        "WHERE id = $1::uuid -- lock:nightly-finish",
        "S33"
      );
    },
  },
  {
    id: "S34",
    name: "N-E1 invoice email tenant JOIN",
    apply: function () {
      patch(
        "invoiceEmail",
        "JOIN public.service_invoices inv_own ON inv_own.id = $2::uuid AND inv_own.tenant_id = $1::uuid -- lock:invoice-email-tenant",
        "JOIN public.service_invoices inv_own ON inv_own.id = $2::uuid -- lock:invoice-email-tenant",
        "S34"
      );
    },
  },
];

process.on("exit", restore);
function abortRestore() {
  restore();
  process.exit(1);
}
process.on("SIGINT", abortRestore);
process.on("SIGTERM", abortRestore);

console.log("BASELINE");
const base = runTests();
if (base.failed) {
  console.error("BASELINE FAILED failCount=" + base.failCount, base.out);
  restore();
  process.exit(1);
}
console.log("BASELINE ok", base.out);

const only = new Set(process.argv.slice(2).filter(function (a) { return /^(S|M)\d+[a-z]?$/.test(a); }));
const selected = only.size ? mutants.filter(function (m) { return only.has(m.id); }) : mutants;

let killed = 0;
const rows = [];
for (let i = 0; i < selected.length; i++) {
  restore();
  const m = selected[i];
  try {
    m.apply();
  } catch (e) {
    console.error(m.id, "APPLY FAIL", e.message);
    rows.push({ id: m.id, name: m.name, result: "APPLY_FAIL" });
    continue;
  }
  const r = runTests();
  const result = r.failed ? "KILLED" : "SURVIVED";
  if (r.failed) killed += 1;
  console.log(m.id, m.name, result, r.out);
  rows.push({ id: m.id, name: m.name, result: result });
}
restore();
console.log("KILLED", killed, "/", selected.length);
for (let i = 0; i < rows.length; i++) {
  console.log(rows[i].id, rows[i].result, rows[i].name);
}
if (killed !== selected.length) process.exit(2);
