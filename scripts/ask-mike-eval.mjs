#!/usr/bin/env node
/**
 * Ask Mike eval pack.
 *
 * Offline (default): confirm the ~10 grounded questions map to registered tools.
 * Live: ASK_EVAL_URL=https://web-app-data.vercel.app ASK_EVAL_COOKIE='...' npm run ask-eval -- --live
 */
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath, pathToFileURL } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const live = process.argv.indexOf("--live") >= 0;

function registeredTools() {
  const src = readFileSync(join(root, "app/lib/askTools.ts"), "utf8");
  const names = [];
  const re = /name:\s*"(get_[a-z0-9_]+)"/g;
  let match;
  while ((match = re.exec(src)) !== null) {
    if (names.indexOf(match[1]) < 0) names.push(match[1]);
  }
  return names;
}

async function loadEval() {
  const url = pathToFileURL(join(root, "app/lib/askEval.ts")).href;
  return import(url);
}

async function runOffline() {
  const evalMod = await loadEval();
  const report = evalMod.runOfflineAskEval(registeredTools());
  console.log("Ask Mike offline eval: " + report.passed + "/" + report.total + " passed");
  for (let i = 0; i < report.results.length; i++) {
    const row = report.results[i];
    const mark = row.pass ? "PASS" : "FAIL";
    console.log(
      "  [" + mark + "] " + row.id + " (" + row.domain + ") → " + row.suggested.join(", ")
    );
    for (let r = 0; r < row.reasons.length; r++) {
      console.log("           " + row.reasons[r]);
    }
  }
  return report.failed === 0;
}

async function runLive() {
  const evalMod = await loadEval();
  const base = String(process.env.ASK_EVAL_URL || "").replace(/\/$/, "");
  const cookie = String(process.env.ASK_EVAL_COOKIE || "");
  if (!base || !cookie) {
    console.error("Live eval needs ASK_EVAL_URL and ASK_EVAL_COOKIE.");
    return false;
  }
  const cases = evalMod.ASK_EVAL_CASES;
  const results = [];
  for (let i = 0; i < cases.length; i++) {
    const evalCase = cases[i];
    let live;
    try {
      const res = await fetch(base + "/api/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: JSON.stringify({
          question: evalCase.question,
          year: "all",
          month: "all",
          salesman: "all",
          branch: "all",
          history: [],
        }),
      });
      const data = await res.json();
      live = {
        toolsCalled: Array.isArray(data.tools) ? data.tools : [],
        sources: Array.isArray(data.sources) ? data.sources : [],
        nextSteps: Array.isArray(data.nextSteps) ? data.nextSteps : [],
        answer: String(data.answer || data.error || ""),
        error: res.ok ? "" : String(data.error || res.status),
      };
    } catch (e) {
      live = {
        toolsCalled: [],
        sources: [],
        nextSteps: [],
        answer: "",
        error: e && e.message ? String(e.message) : "request failed",
      };
    }
    const scored = evalMod.scoreAskEval(evalCase, live);
    results.push({ evalCase: evalCase, live: live, scored: scored });
    const mark = scored.pass ? "PASS" : "FAIL";
    console.log("  [" + mark + "] " + evalCase.id + " — " + evalCase.question);
    if (live.toolsCalled.length) console.log("           tools: " + live.toolsCalled.join(", "));
    if (scored.reasons.length) console.log("           " + scored.reasons.join("; "));
    if (live.answer) console.log("           " + live.answer.replace(/\s+/g, " ").slice(0, 220));
  }
  let passed = 0;
  for (let i = 0; i < results.length; i++) {
    if (results[i].scored.pass) passed += 1;
  }
  console.log("Ask Mike live eval: " + passed + "/" + results.length + " passed");
  return passed === results.length;
}

const ok = live ? await runLive() : await runOffline();
process.exit(ok ? 0 : 1);
