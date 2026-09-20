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
const letterBlast = read("app/lib/collections/letterBlast.ts");
const blastPanel = read("app/components/collections/LetterBlastPanel.tsx");
const notesPage = read("app/collections/notes/page.tsx");
const notesClient = read("app/collections/notes/CollectionNotesClient.tsx");
const letterheadPage = read("app/collections/letterhead/page.tsx");
const letterheadForm = read("app/components/collections/LetterheadSettingsForm.tsx");
const letterTypesPage = read("app/collections/letter-types/page.tsx");
const letterTypesClient = read("app/collections/letter-types/LetterTypeMasterClient.tsx");
const layout = read("app/collections/layout.tsx");
const landingPage = read("app/collections/page.tsx");
const agingPage = read("app/collections/homepage/page.tsx");
const homepageUi = read("app/components/collections/CollectionsHomepage.tsx");
const homepageLib = read("app/lib/collections/homepage.ts");
const homepageLoad = read("app/lib/collections/loadHomepage.ts");
const askUi = read("app/components/AskMike.tsx");
const voiceUi = read("app/components/AskMikeVoiceTalk.tsx");
const savedUi = read("app/components/AskMikeSaved.tsx");
const askOpen = read("app/lib/askMikeOpen.ts");
const askTools = read("app/lib/askTools.ts");
const collectionsAsk = read("app/lib/collections/askMike.ts");
const collectionsAskTools = read("app/lib/collections/askTools.ts");
const askRun = read("app/lib/ask/run.ts");
const askRoute = read("app/api/ask/route.ts");
const pkg = read("package.json");

check("layout gates Collections product", /requireProductPage/.test(layout) && /"collections"/.test(layout));
check(
  "landing is /collections command center",
  /CollectionsHomepage/.test(landingPage) && !/redirect\(/.test(landingPage)
);
check("aging dashboard stays at /collections/homepage", /CollectionsAgingCards/.test(agingPage) && /CollectionsPageFrame/.test(agingPage));
check(
  "homepage KPIs reuse manager strip",
  /buildCollectionsHomepageKpis/.test(homepageLib) && /loadCollectionsManagerStrip/.test(homepageLoad)
);
check("homepage has Ask Mike Collections card", /Ask Mike Collections/.test(homepageUi) && /openAskMike/.test(homepageUi));
check("homepage is not a second voice impl", !/SpeechRecognition/.test(homepageUi) && !/AskMikeVoice/.test(homepageUi));
check("shell mounts Ask Mike host outside sidebar", /CollectionsAskMikeHost/.test(shell) && /<\/aside>[\s\S]*CollectionsAskMikeHost/.test(shell));
check("shell Ask Mike buttons", /CollectionsAskMikeButton/.test(shell) && /CollectionsAskMikeMobileButton/.test(shell));
check("host reuses AskMike drawer", /<AskMike/.test(host) && /surface="collections"/.test(host) && /mcubed:ask-mike/.test(host));
check("panel reuses AskMikeSaved + Run", /AskMikeSaved/.test(panel) && /onRerun/.test(panel) && /openAskMike/.test(panel));
check("panel on Aging/Task List frame", /CollectionsAskMikePanel/.test(frame) && /CollectionsManagerStrip/.test(frame));
check("panel on Letters page wrapper only", /CollectionsAskMikePanel/.test(lettersPage) && /CollectionLettersClient/.test(lettersPage) && /CollectionLettersChrome/.test(lettersPage));
check("panel on Notes page wrapper", /CollectionsAskMikePanel/.test(notesPage) && /CollectionNotesClient/.test(notesPage));
check("panel on letterhead page wrapper", /CollectionsAskMikePanel/.test(letterheadPage) && /LetterheadSettingsForm/.test(letterheadPage));
check("panel on letter-types page wrapper", /CollectionsAskMikePanel/.test(letterTypesPage) && /LetterTypeMasterClient/.test(letterTypesPage));
check("did not rewrite Aging cards", !/AskMike/.test(agingCards) && !/ask-mike/.test(agingCards));
check("did not rewrite Task List core", !/AskMike/.test(taskList) && !/ask-mike/.test(taskList));
check("did not rewrite Letters client / PDF", !/AskMike/.test(lettersClient) && !/AskMike/.test(letterPdf));
check("did not rewrite blast email", !/AskMike/.test(letterBlast) && !/AskMike/.test(blastPanel));
check("did not rewrite notes / letterhead / letter-type cores", !/AskMike/.test(notesClient) && !/AskMike/.test(letterheadForm) && !/AskMike/.test(letterTypesClient));
check("saved open event", /saved/.test(askOpen) && /pendingSaved/.test(askUi));
check("AskMikeSaved still has Schedule", /AskMikeSchedules/.test(savedUi) && /Schedule/.test(savedUi));
check("collections drawer hides Predict", /collectionsSurface/.test(askUi) && /Ask Mike · Collections/.test(askUi));
check(
  "Collections reuses shared mobile voice-to-talk",
  /useAskMikeVoiceTalk/.test(askUi) && /AskMikeVoiceButton/.test(askUi) && /sm:hidden/.test(voiceUi)
);
check("Collections panel is not a second voice impl", !/SpeechRecognition/.test(panel) && !/AskMikeVoice/.test(panel));
check("collections tools master-gated", /Collections is master-only/.test(collectionsAskTools) && /get_collections_aging/.test(collectionsAskTools));
check("collections tools cover PTP letters calendar letterhead collectors", /get_collections_letters/.test(collectionsAskTools) && /get_collections_promises/.test(collectionsAskTools) && /get_collections_over_promise/.test(collectionsAskTools) && /get_collections_letterhead/.test(collectionsAskTools) && /get_collections_calendar/.test(collectionsAskTools) && /get_collections_collectors/.test(collectionsAskTools));
check("letter tool reads history only", /does not send/.test(collectionsAskTools) && /listLetterHistory/.test(collectionsAskTools));
check("useful desk prompts", /Who's past due/.test(collectionsAsk) && /Who broke PTP/.test(collectionsAsk) && /Chase today/.test(collectionsAsk) && /Letter status/.test(collectionsAsk) && /Calendar follow-ups/.test(collectionsAsk));
check("collections system prompt is not BI sales", /collectionsAskSystemPrompt/.test(askRun) && /not Ask Mike BI sales/.test(collectionsAsk) && /get_customer_360/.test(collectionsAsk) === false);
check("openaiAskTools can filter collections", /collectionsOnly/.test(askTools) && /get_collections_/.test(askTools));
check("ask tools register collections", /COLLECTIONS_ASK_TOOLS/.test(askTools));
check("ask API passes tenant + surface", /tenantId/.test(askRoute) && /surface/.test(askRoute));
check("stays off Hermes B2B", !/hermes/i.test(collectionsAskTools) && !/hermes b2b/i.test(panel));
check("npm check script", /collections-ask-mike-check/.test(pkg) && /askMike\.test\.ts/.test(pkg) && /homepage\.test\.ts/.test(pkg));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Collections Ask Mike check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
