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
import { runLiveSumContract, writeSumMarkdown } from "./live";

async function main() {
  assertLiveConfigIfRequested();
  if (!hasLiveE2eEnv()) {
    console.log("combined-sum skip: " + liveE2eSkipReason());
    console.log("env present:", JSON.stringify(describeE2eEnvPresence()));
    process.exit(0);
  }
  const batch = readBatch();
  const envName = readE2eEnv();
  const ran = await runLiveSumContract();
  if (ran.skipped) {
    console.log("combined-sum skip: " + ran.skipped);
    process.exit(0);
  }
  const dest = writeSumMarkdown(ran.results, batch, envName);
  for (let i = 0; i < ran.results.length; i++) {
    const r = ran.results[i];
    const tag = r.stopped ? "STOP" : r.ok ? "PASS" : "FAIL";
    console.log(tag + " " + r.path);
    if (!r.ok) console.log(r.detail);
  }
  if (ran.stopped) console.log(ran.stopped);
  console.log("wrote " + dest);
  process.exit(ran.ok ? 0 : 1);
}

main().catch(function (err) {
  const msg = err && err.message ? String(err.message) : "combined-sum failed";
  console.error(msg);
  process.exit(1);
});
