#!/usr/bin/env node
/**
 * Guard mutants for AskMike Service D. Restores sources after each mutant.
 * Local only — never run against a live DB. Single-guard S1–S24 (EPM list)
 * plus extras. Baseline red fails the run.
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
];

function runTests() {
  const result = spawnSync(
    process.execPath,
    [tsxCli, "--test", "--test-force-exit", "--experimental-test-module-mocks"].concat(tests),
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
    name: "presented JS throw off (keep SQL draft)",
    apply: function () {
      patch(
        "estimates",
        "if (status === \"presented\") throw serviceClientError(409, \"This estimate is locked. Revise to draft to edit.\");",
        "",
        "S1"
      );
    },
  },
  {
    id: "S2",
    name: "presented SQL draft lock off (keep JS throw)",
    apply: function () {
      writeFileSync(
        FILES.estimates,
        originals.estimates.split("AND e.status = 'draft'").join("AND e.status IN ('draft','presented')")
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
    name: "sign declined SQL off (keep JS)",
    apply: function () {
      patch(
        "estimates",
        "AND e.id = $2::uuid AND e.status = 'presented' AND e.sold_option_id IS NULL",
        "AND e.id = $2::uuid AND e.status IN ('presented','declined') AND e.sold_option_id IS NULL",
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
        "AND o.id = $3::uuid AND e.id = o.estimate_id AND e.tenant_id = o.tenant_id",
        "AND o.id = $3::uuid AND e.tenant_id = o.tenant_id",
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
    name: "sign EXISTS snap match off (keep presented + $6/$7 binds)",
    apply: function () {
      patch(
        "estimates",
        "AND EXISTS (\\n SELECT 1 FROM public.service_estimate_options o\\n WHERE o.id = $3::uuid AND o.estimate_id = e.id AND o.tenant_id = e.tenant_id\\n AND o.snapped_at = $6::timestamptz AND o.snap_total = $7::numeric\\n )",
        "AND $6::timestamptz IS NOT NULL AND $7::numeric IS NOT NULL",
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
    name: "getEstimate tenant predicate off",
    apply: function () {
      patch(
        "estimates",
        "WHERE \" + serviceTenantSql(\"e\", \"$1\") + \" AND e.id = $2::uuid AND e.deleted_at IS NULL\\n LIMIT 1\", [tenantId, id]",
        "WHERE e.id = $2::uuid AND e.deleted_at IS NULL\\n LIMIT 1\", [tenantId, id]",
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
    name: "qty > 0 JS off",
    apply: function () {
      patch("estimates", "if (!(qty > 0)) throw serviceClientError(400, \"qty must be greater than 0\");", "", "S13");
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
    name: "invoice existing-row return off",
    apply: function () {
      patch(
        "invoices",
        "if (existing[0]) return { invoice: await getInvoice(tenantId, String(existing[0].id)), existing: true };",
        "",
        "S15"
      );
    },
  },
  {
    id: "S16",
    name: "invoice NOT EXISTS off (keep CAS $3)",
    apply: function () {
      patch(
        "invoices",
        "AND e.updated_at = $3::timestamptz\\n AND NOT EXISTS (\\n SELECT 1 FROM public.service_invoices i\\n WHERE i.tenant_id = e.tenant_id AND i.estimate_id = e.id AND i.voided_at IS NULL\\n )",
        "AND e.updated_at = $3::timestamptz",
        "S16"
      );
    },
  },
  {
    id: "S17",
    name: "invoice CAS updated_at off (keep NOT EXISTS, keep $3 bind)",
    apply: function () {
      patch(
        "invoices",
        "AND e.updated_at = $3::timestamptz",
        "AND $3::timestamptz IS NOT NULL",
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
        "SET status = 'invoiced', updated_at = clock_timestamp()",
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
    name: "payment method required off",
    apply: function () {
      patch(
        "invoices",
        "if (!method) throw serviceClientError(400, \"method is required (cash, check, card, ACH, financing, other)\");",
        "",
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
    name: "listInvoices tenant predicate off",
    apply: function () {
      patch(
        "invoices",
        "WHERE \" +\n          serviceTenantSql(\"i\", \"$1\") +\n          \" AND i.voided_at IS NULL\\n ORDER BY i.number DESC\",",
        "WHERE i.voided_at IS NULL\\n ORDER BY i.number DESC\",",
        "S23"
      );
    },
  },
  {
    id: "S24",
    name: "withServiceWrite auth fail passthrough off",
    apply: function () {
      patch("dWrite", "if (!scoped.ok) return scoped.response;", "if (!scoped.ok) { /* off */ }", "S24");
    },
  },
  {
    id: "S25",
    name: "getInvoice tenant predicate off",
    apply: function () {
      patch(
        "invoices",
        "LEFT JOIN public.service_estimates e ON e.id = i.estimate_id AND e.tenant_id = i.tenant_id\\n WHERE \" +\n      serviceTenantSql(\"i\", \"$1\") +\n      \" AND i.id = $2::uuid\\n LIMIT 1\",",
        "LEFT JOIN public.service_estimates e ON e.id = i.estimate_id AND e.tenant_id = i.tenant_id\\n WHERE i.id = $2::uuid\\n LIMIT 1\",",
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
    name: "payment zero amount allowed",
    apply: function () {
      patch(
        "dSql",
        "if (!(n > 0) || n > 9999999999.99) {\n    throw serviceClientError(400, \"amount must be a non-zero number\");\n  }",
        "if (n > 9999999999.99) {\n    throw serviceClientError(400, \"amount must be a non-zero number\");\n  }",
        "S28"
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

const only = new Set(process.argv.slice(2).filter(function (a) { return /^(S|M)\d+$/.test(a); }));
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
