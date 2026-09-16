#!/usr/bin/env node
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const checks = [];

function check(name, ok, detail) {
  checks.push({ name: name, ok: !!ok, detail: detail || "" });
}

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

const shell = read("app/components/CollectionsShell.tsx");
const host = read("app/components/CollectionsAskMikeHost.tsx");
const panel = read("app/components/CollectionsAskMikePanel.tsx");
const frame = read("app/components/CollectionsPageFrame.tsx");
const lettersPage = read("app/collections/letters/page.tsx");
const lettersClient = read("app/collections/letters/CollectionLettersClient.tsx");
const agingCards = read("app/components/CollectionsAgingCards.tsx");
const taskList = read("app/components/CollectionsTaskList.tsx");
const letterPdf = read("app/lib/collections/letterPdf.ts");
const layout = read("app/collections/layout.tsx");
const askUi = read("app/components/AskMike.tsx");
const savedUi = read("app/components/AskMikeSaved.tsx");
const askOpen = read("app/lib/askMikeOpen.ts");
const askTools = read("app/lib/askTools.ts");
const collectionsAskTools = read("app/lib/collections/askTools.ts");
const askRoute = read("app/api/ask/route.ts");
const pkg = read("package.json");

check("layout still master-only", /requireMasterPage/.test(layout));
check("shell mounts Ask Mike host outside sidebar", /CollectionsAskMikeHost/.test(shell) && /<\/aside>[\s\S]*CollectionsAskMikeHost/.test(shell));
check("shell Ask Mike buttons", /CollectionsAskMikeButton/.test(shell) && /CollectionsAskMikeMobileButton/.test(shell));
check("host reuses AskMike drawer", /<AskMike/.test(host) && /surface="collections"/.test(host) && /mcubed:ask-mike/.test(host));
check("panel reuses AskMikeSaved + Run", /AskMikeSaved/.test(panel) && /onRerun/.test(panel) && /openAskMike/.test(panel));
check("panel on Aging/Task List frame", /CollectionsAskMikePanel/.test(frame) && /CollectionsManagerStrip/.test(frame));
check("panel on Letters page wrapper only", /CollectionsAskMikePanel/.test(lettersPage) && /CollectionLettersClient/.test(lettersPage) && /CollectionLettersChrome/.test(lettersPage));
check("did not rewrite Aging cards", !/AskMike/.test(agingCards) && !/ask-mike/.test(agingCards));
check("did not rewrite Task List core", !/AskMike/.test(taskList) && !/ask-mike/.test(taskList));
check("did not rewrite Letters client / PDF", !/AskMike/.test(lettersClient) && !/AskMike/.test(letterPdf));
check("saved open event", /saved/.test(askOpen) && /pendingSaved/.test(askUi));
check("AskMikeSaved still has Schedule", /AskMikeSchedules/.test(savedUi) && /Schedule/.test(savedUi));
check("collections tools master-gated", /Collections is master-only/.test(collectionsAskTools) && /get_collections_aging/.test(collectionsAskTools));
check("ask tools register collections", /COLLECTIONS_ASK_TOOLS/.test(askTools));
check("ask API passes tenant + surface", /tenantId/.test(askRoute) && /surface/.test(askRoute));
check("npm check script", /collections-ask-mike-check/.test(pkg) && /askMike\.test\.ts/.test(pkg));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Collections Ask Mike check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
