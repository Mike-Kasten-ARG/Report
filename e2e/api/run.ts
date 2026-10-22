/**
 * CLI: npx tsx e2e/api/run.ts
 * Skips cleanly (exit 0) unless E2E_LIVE=1 and the live guard is satisfied.
 * Never logs credentials.
 */
import {
  readBatch,
  readE2eEnv,
  hasLiveE2eEnv,
  liveE2eSkipReason,
  describeE2eEnvPresence,
  assertLiveConfigIfRequested,
} from "../env";
import { runLiveSumPasses, writeSumMarkdown, type LiveEndpointResult } from "./live";

async function main() {
  assertLiveConfigIfRequested();
  if (!hasLiveE2eEnv()) {
    console.log("combined-sum skip: " + liveE2eSkipReason());
    console.log("env present:", JSON.stringify(describeE2eEnvPresence()));
    process.exit(0);
  }
  const batch = readBatch();
  const envName = readE2eEnv();
  const ran = await runLiveSumPasses();
  if (ran.skipped) {
    console.log("combined-sum skip: " + ran.skipped);
    process.exit(0);
  }
  const flat: LiveEndpointResult[] = [];
  for (let p = 0; p < ran.passes.length; p++) {
    const pass = ran.passes[p];
    console.log("pass " + pass.user + (pass.skipped ? " skip: " + pass.skipped : ""));
    if (pass.skipped) continue;
    for (let i = 0; i < pass.results.length; i++) {
      const r = pass.results[i];
      flat.push(r);
      const tag = r.stopped ? "STOP" : r.ok ? "PASS" : "FAIL";
      console.log(tag + " " + pass.user + " " + r.path);
      if (!r.ok) console.log(r.detail);
    }
  }
  const dest = writeSumMarkdown(flat, batch, envName);
  if (ran.stopped) console.log(ran.stopped);
  console.log("wrote " + dest);
  process.exit(ran.ok ? 0 : 1);
}

main().catch(function (err) {
  const msg = err && err.message ? String(err.message) : "combined-sum failed";
  console.error(msg);
  process.exit(1);
});
