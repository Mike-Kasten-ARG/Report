import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { allowPendingNotices, readBatch, readScreenshotDir } from "../env";

export type SmokeOutcome = "pass" | "fail" | "expected-notice" | "na" | "blocked";

export type SmokeSummary = Record<SmokeOutcome, number>;

export function emptySummary(): SmokeSummary {
  return { pass: 0, fail: 0, "expected-notice": 0, na: 0, blocked: 0 };
}

export function pendingNoticesBlockExit(summary: SmokeSummary): boolean {
  return summary["expected-notice"] > 0 && !allowPendingNotices();
}

export function formatSmokeSummary(summary: SmokeSummary): string {
  return (
    "e2e summary: " +
    summary.pass +
    " pass, " +
    summary.fail +
    " fail, " +
    summary["expected-notice"] +
    " EXPECTED-NOTICE, " +
    summary.na +
    " na, " +
    summary.blocked +
    " blocked"
  );
}

export function summaryBasename(batch: string, viewport: number): string {
  return "cc-" + batch + "-" + viewport + "-summary";
}

export function writeSmokeSummary(
  summary: SmokeSummary,
  envName: string,
  viewport: number
): { json: string; md: string } {
  const dir = readScreenshotDir();
  mkdirSync(dir, { recursive: true });
  const batch = readBatch();
  const base = summaryBasename(batch, viewport);
  const jsonPath = join(dir, base + ".json");
  const mdPath = join(dir, base + ".md");
  const payload = {
    batch: batch,
    viewport: viewport,
    env: envName,
    pass: summary.pass,
    fail: summary.fail,
    "expected-notice": summary["expected-notice"],
    na: summary.na,
    blocked: summary.blocked,
    pendingAllowed: allowPendingNotices(),
  };
  writeFileSync(jsonPath, JSON.stringify(payload, null, 2));
  const md = [
    "# cc-" + batch + " " + viewport + " smoke summary (" + envName + ")",
    "",
    "| status | count |",
    "|---|---|",
    "| pass | " + summary.pass + " |",
    "| fail | " + summary.fail + " |",
    "| EXPECTED-NOTICE | " + summary["expected-notice"] + " |",
    "| na | " + summary.na + " |",
    "| blocked | " + summary.blocked + " |",
    "",
    summary["expected-notice"]
      ? "EXPECTED-NOTICE is never a pass. Set `E2E_ALLOW_PENDING=1` to exit 0 when pending later-batch screens remain."
      : "",
    "",
  ].join("\n");
  writeFileSync(mdPath, md);
  return { json: jsonPath, md: mdPath };
}

export function pendingNoticeError(count: number): string {
  return (
    "EXPECTED-NOTICE " +
    count +
    " (pending later-batch screens are not a pass). Set E2E_ALLOW_PENDING=1 to allow a zero exit."
  );
}
