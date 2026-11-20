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

const layout = read("app/crm/layout.tsx");
const chrome = read("app/components/CrmChrome.tsx");
const host = read("app/components/CrmAskMikeHost.tsx");
const desk = read("app/components/CrmAskMikeDesk.tsx");
const askUi = read("app/components/AskMike.tsx");
const voiceUi = read("app/components/AskMikeVoiceTalk.tsx");
const savedUi = read("app/components/AskMikeSaved.tsx");
const askOpen = read("app/lib/askMikeOpen.ts");
const askTools = read("app/lib/askTools.ts");
const crmAsk = read("app/lib/crm/askMike.ts");
const crmAskTools = read("app/lib/crm/askTools.ts");
const askRun = read("app/lib/ask/run.ts");
const askRoute = read("app/api/ask/route.ts");
const pkg = read("package.json");
const accounts = read("app/lib/crm/accounts.ts");
const contacts = read("app/lib/crm/contacts.ts");
const schema = read("app/lib/crm/schema.sql");
const collectionsAsk = read("app/lib/collections/askMike.ts");
const collectionsTools = read("app/lib/collections/askTools.ts");
const collectionsPanel = read("app/components/CollectionsAskMikePanel.tsx");
const predictRoute = read("app/api/predict/route.ts");
const predictTypes = read("app/lib/predictive/types.ts");
const predictCrm = read("app/lib/predictive/crm.ts");
const predictCrmItems = read("app/lib/predictive/crmPredict.ts");
const predictRules = read("app/lib/predictive/rules.ts");
const accountsList = read("app/crm/accounts/AccountsListClient.tsx");
const contactsClient = read("app/crm/contacts/CrmContactsClient.tsx");
const homepageUi = read("app/components/crm/CrmHomepage.tsx");
const homepageLib = read("app/lib/crm/homepage.ts");
const homepagePage = read("app/crm/page.tsx");
const quotesTable = read("app/crm/quotes/QuotesTable.tsx");
const quotesList = read("app/crm/quotes/page.tsx");
const quotesClient = read("app/crm/quotes/QuotesListClient.tsx");
const quoteDetail = read("app/crm/quotes/[id]/page.tsx");
const soDetail = read("app/crm/orders/[id]/page.tsx");
const quoteTruth = read("app/lib/crm/quoteTruth.ts");
const quoteTruthModel = read("app/lib/crm/quoteTruthModel.ts");
const helpQuotes = read("app/lib/help/crm/quotes.ts");
const helpOverview = read("app/lib/help/crm/overview.ts");

check("layout gates CRM product", /requireProductPage/.test(layout) && /"crm"/.test(layout));
check("layout mounts Ask Mike host", /CrmAskMikeHost/.test(layout));
check("chrome mounts desk + button", /CrmAskMikeDesk/.test(chrome) && /CrmAskMikeButton/.test(chrome));
check("host reuses AskMike drawer", /<AskMike/.test(host) && /surface="crm"/.test(host) && /mcubed:ask-mike/.test(host));
check("desk reuses AskMikeSaved + Run", /AskMikeSaved/.test(desk) && /onRerun/.test(desk) && /openAskMike/.test(desk));
check(
  "desk audience copy matches viewer role instead of hardcoded Master-only",
  /crmAskDeskAudienceCopy/.test(desk) &&
    /useSession/.test(desk) &&
    !/Master-only\. Accounts/.test(desk) &&
    /crmAskDeskAudienceCopy/.test(crmAsk) &&
    /Tenant admin\./.test(crmAsk)
);
check("CRM drawer shows Predict toggle", /crmSurface/.test(askUi) && /Ask Mike · CRM/.test(askUi) && /hidePredict = collectionsSurface/.test(askUi) && /surface", "crm"/.test(askUi));
check("desk has Predict button", /Predict/.test(desk) && /predict: true/.test(desk));
check("Collections drawer still hides Predict", /hidePredict/.test(askUi) && /Ask Mike · Collections/.test(askUi));
check("CRM predict reuses /api/predict", /surface === "crm"/.test(predictRoute) && /runCrmPredictions/.test(predictRoute) && /resolveSessionCrmScope/.test(predictRoute) && !/CRM is master-only/.test(predictRoute));
check(
  "CRM predictors are pipeline/opps/accounts/contacts/prospects not BI sales",
  /crm_pipeline_slip/.test(predictTypes) &&
    /crm_quote_expiry/.test(predictTypes) &&
    /crm_account_hold/.test(predictTypes) &&
    /crm_prospect_stall/.test(predictTypes) &&
    /crm_contact_gap/.test(predictTypes) &&
    /Not BI sales forecasts/.test(predictTypes)
);
check("CRM predict uses makePrediction + existing loaders", /makePrediction/.test(predictCrmItems) && /listCrmOpportunities/.test(predictCrm) && /listCrmQuotes/.test(predictCrm) && /listCrmAccounts/.test(predictCrm) && /listCrmProspects/.test(predictCrm) && /loadCrmContacts/.test(predictCrm));
check("CRM predict scores live with BI rules", /pipelineSlipScore/.test(predictRules) && /quoteExpiryScore/.test(predictRules));
check("did not rewrite Near me list-page cores", /CrmNearMeControl/.test(accountsList) && /CrmNearMeControl/.test(contactsClient) && !/runCrmPredictions/.test(accountsList) && !/runCrmPredictions/.test(contactsClient));
check(
  "CRM reuses shared mobile voice-to-talk",
  /useAskMikeVoiceTalk/.test(askUi) && /AskMikeVoiceButton/.test(askUi) && /sm:hidden/.test(voiceUi)
);
check("CRM desk is not a second voice impl", !/SpeechRecognition/.test(desk) && !/AskMikeVoice/.test(desk));
check("saved open event still shared", /saved/.test(askOpen) && /pendingSaved/.test(askUi));
check("AskMikeSaved still has Schedule", /AskMikeSchedules/.test(savedUi) && /Schedule/.test(savedUi));
check("CRM tools book-scoped", /canUseCrmAsk/.test(crmAskTools) && /scope: gated\.scope/.test(crmAskTools) && /get_crm_accounts/.test(crmAskTools) && !/CRM is master-only/.test(crmAskTools));
check(
  "CRM tools cover accounts contacts prospects opps quotes dash audit predict",
  /get_crm_accounts/.test(crmAskTools) &&
    /get_crm_contacts/.test(crmAskTools) &&
    /get_crm_prospects/.test(crmAskTools) &&
    /get_crm_opportunities/.test(crmAskTools) &&
    /get_crm_quotes/.test(crmAskTools) &&
    /get_crm_open_opps_dash/.test(crmAskTools) &&
    /get_crm_coaching/.test(crmAskTools) &&
    /get_crm_audit/.test(crmAskTools) &&
    /get_crm_predictions/.test(crmAskTools) &&
    /get_crm_account_prep/.test(crmAskTools) &&
    /get_crm_meeting_prep/.test(crmAskTools) &&
    /get_crm_territories/.test(crmAskTools) &&
    /get_crm_account_assignment/.test(crmAskTools) &&
    /get_crm_assignment_history/.test(crmAskTools)
);
check(
  "Prep this meeting uses Brief exports and account-prep loaders",
  /CRM_PREP_MEETING_CHIP_LABEL/.test(crmAsk) &&
    /get_crm_meeting_prep/.test(crmAsk) &&
    /formatMeetingBrief/.test(read("app/lib/crm/meetingPrep.ts")) &&
    /loadCrmAccountPrep/.test(read("app/lib/crm/meetingPrepLoad.ts")) &&
    /listCrmQuotes/.test(read("app/lib/crm/meetingPrepLoad.ts")) &&
    /PrepThisMeetingButton/.test(read("app/crm/accounts/[id]/page.tsx")) &&
    /PrepThisMeetingButton/.test(read("app/components/crm/CrmTodaySalespersonCard.tsx")) &&
    /CrmMeetingPrepHost/.test(read("app/crm/layout.tsx")) &&
    /demoJson/.test(read("app/api/crm/accounts/[id]/meeting-prep/route.ts"))
);
const overlay = read("app/lib/demo/overlay.ts");
const display = read("app/lib/ask/display.ts");
const accountPrep = read("app/lib/crm/accountPrep.ts");
const accountPrepLoad = read("app/lib/crm/accountPrepLoad.ts");
const meetingBrief = read("app/lib/crm/meetingBrief.ts");
check(
  "Demo ON meeting-prep resolves overlay/display names",
  /pickAccountByDemoOverlayName/.test(accountPrepLoad) &&
    /sessionDemoEnabled/.test(accountPrepLoad) &&
    /pickResolvedCrmPrepAccount/.test(accountPrep) &&
    /namedAccountFromPrepMeetingQuestion/.test(meetingBrief)
);
check(
  "Ask Mike CRM tool results overlay names when Demo is on",
  /applyDemoOverlay/.test(askRun) && /overlayCrmTools/.test(askRun)
);
check(
  "Account-context meeting-prep tool JSON keeps nteCustomerId for Demo overlay",
  /nteCustomerId: context\.nteCustomerId/.test(crmAskTools) &&
    /informCustomerId: context\.informCustomerId/.test(crmAskTools) &&
    /accountId: context\.accountId/.test(crmAskTools)
);
check(
  "Ask Mike strips ** and never links yourcrm.com",
  /stripAskMarkdownBold/.test(display) &&
    /yourcrm\.com/.test(display) &&
    /polishAskAnswer/.test(askRun) &&
    /sanitizeAskHref/.test(askUi) &&
    /Never yourcrm\.com/.test(crmAsk) &&
    !/yourcrm\.com/.test(crmAskTools)
);
check(
  "Prep this account uses GTown talk-track exports",
  /CRM_PREP_ACCOUNT_CHIP_LABEL/.test(crmAsk) &&
    /CRM_PREP_ACCOUNT_QUESTION/.test(crmAsk) &&
    /CRM_PREP_ACCOUNT_GUIDANCE/.test(crmAsk) &&
    /isPrepAccountQuestion/.test(crmAsk) &&
    /get_crm_account_prep/.test(crmAsk) &&
    /formatAccountTalkTrack/.test(read("app/lib/crm/accountPrep.ts")) &&
    /CRM_PREP_ACCOUNT_CHIP_LABEL/.test(desk) &&
    /isPrepAccountQuestion/.test(desk) &&
    /fetchCrmAccountPrepContext/.test(desk) &&
    /Prepping/.test(desk) &&
    /displayCrmPrepAccountPrompt/.test(askUi) &&
    /prepSoftNote/.test(askUi) &&
    /Prepping this account/.test(askUi)
);
const talkTrackSrc = read("app/lib/crm/accountTalkTrack.ts");
check(
  "prep router is not greedy and does not steal prepare/prepay/prep inventory",
  !/\/prep\|/.test(talkTrackSrc) &&
    /\\bprep this account\\b/.test(talkTrackSrc) &&
    /talk\[-\\s\]\?track/.test(talkTrackSrc) &&
    /\\bcall prep\\b/.test(talkTrackSrc)
);
check(
  "account activity list expands Inform cust_num aliases",
  /withExpandedAccountKeys/.test(read("app/lib/crm/activitiesMvp.ts")) &&
    /informCustomerId/.test(read("app/lib/crm/activitiesMvp.ts")) &&
    /accountCustNums/.test(read("app/lib/crm/activitiesMvp.ts"))
);
check("desk prep attaches prepContext", /prepContext/.test(desk) && /prepContext/.test(askOpen) && /pendingPrepContext/.test(askUi));
check("CRM tools read CRM_DATABASE_URL loaders", /listCrmAccounts/.test(crmAskTools) && /loadCrmContacts/.test(crmAskTools) && /listCrmProspects/.test(crmAskTools) && /listCrmOpportunities/.test(crmAskTools) && /listCrmQuotes/.test(crmAskTools) && /listCrmAuditEvents/.test(crmAskTools));
check("accounts still nte_customer SELECT only", /FROM public.nte_customer/.test(accounts) && !/ALTER TABLE/.test(accounts) && !/ADD COLUMN/.test(accounts));
check("contacts still nte_contacts", /nte_contacts/.test(contacts) && !/ALTER TABLE/.test(contacts) && !/ADD COLUMN/.test(contacts));
check("no ADD COLUMN on NTE in CRM Ask Mike", !/ADD COLUMN/.test(crmAsk) && !/ADD COLUMN/.test(crmAskTools) && !/ALTER TABLE/.test(crmAskTools) && !/ADD COLUMN/.test(predictCrm) && !/ALTER TABLE/.test(predictCrm) && !/ADD COLUMN/.test(predictCrmItems));
check("schema pack still probe-before-CREATE", /GRANT only|Do not CREATE|CREATE TABLE IF NOT EXISTS/.test(schema));
check("useful desk prompts", /Open pipeline/.test(crmAsk) && /Quotes out/.test(crmAsk) && /Credit hold/.test(crmAsk) && /Open prospects/.test(crmAsk) && /What changed/.test(crmAsk));
check("CRM system prompt is not BI sales or Collections", /crmAskSystemPrompt/.test(askRun) && /not Ask Mike BI sales/.test(crmAsk) && /not Collections/.test(crmAsk) && /get_crm_predictions/.test(crmAsk) && /get_customer_360/.test(crmAsk) === false && /get_collections_aging/.test(crmAsk) === false);
check("ask fallback can call CRM Predict", /get_crm_predictions/.test(askRun) && /isCrmAskSurface\(surface\)/.test(askRun));
check(
  "CRM pipeline questions use Manager Dashboard figures without a model rewrite",
  /isAskCrmPipelineQuestion/.test(askRun) &&
    /get_crm_open_opps_dash/.test(askRun) &&
    /crmScope:\s*crmScope/.test(askRun) &&
    /before the OpenAI key check/.test(askRun) &&
    /isAskCrmPipelineQuestion/.test(read("app/lib/ask/salesAnswer.ts")) &&
    /weightedPipeline:\s*true/.test(read("app/lib/ask/salesAnswer.ts")) &&
    /renderAskCrmPipeline/.test(read("app/lib/ask/crmPipelineAnswer.ts")) &&
    /buildOpenOpportunitiesDash/.test(read("app/lib/ask/crmPipelineAnswer.ts")) &&
    /scopeCrmOpportunities\(loaded\.opportunities/.test(crmAskTools) &&
    /buildOpenOpportunitiesDash\(scoped\)/.test(crmAskTools) &&
    /markAskCrmOpenOppsDash/.test(crmAskTools) &&
    /markAskCrmOpenOppsDash/.test(askRun) &&
    /hasAskCrmOpenOppsDashProvenance/.test(read("app/lib/ask/salesAnswer.ts")) &&
    /resolveAskCrmActor/.test(askRun) &&
    /resolveCrmTenantId/.test(askRun) &&
    /crmPipelineIntent/.test(read("app/lib/ask/crmPipelineAnswer.ts")) &&
    /get_crm_open_opps_dash/.test(askTools) &&
    /get_crm_coaching/.test(askTools) &&
    !/crmSurface && isAskCrmPipelineQuestion/.test(askRun)
);
check("openaiAskTools can filter CRM", /crmOnly/.test(askTools) && /get_crm_/.test(askTools));
check("ask tools register CRM", /CRM_ASK_TOOLS/.test(askTools));
check("ask API still passes tenant + surface", /tenantId/.test(askRoute) && /surface/.test(askRoute));
check("stays off Hermes B2B", !/hermes b2b/i.test(crmAskTools) && !/hermes b2b/i.test(desk) && /not Hermes/.test(crmAsk));
check("did not rewrite Collections Ask Mike cores", /Ask Mike Collections/.test(collectionsAsk) && /get_collections_aging/.test(collectionsTools) && /CollectionsAskMikePanel/.test(collectionsPanel));
check(
  "CRM homepage leads with Ask your book / Predict wedge",
  /Ask your book/.test(homepageUi) &&
    /aria-label="Ask your book"/.test(homepageUi) &&
    /crmHomepageWedge/.test(homepagePage) &&
    /predict: true/.test(homepageLib) &&
    /openAskMike/.test(homepageUi)
);
check(
  "CRM homepage wedge is not Collections chrome",
  !/CollectionsAskMike/.test(homepageUi) &&
    !/CollectionsHomepage/.test(homepageUi) &&
    !/manager-strip/.test(homepageUi) &&
    !/CollectionsAskMikePanel/.test(homepageUi)
);
check("npm check script", /crm-ask-mike-check/.test(pkg) && /crm\/askMike\.test\.ts/.test(pkg) && /predictive\/crm\.test\.ts/.test(pkg));
check(
  "Ask Mike CRM prompt bans commissions internally",
  /Ask Mike CRM has no commissions/.test(crmAsk) &&
    /Never discuss commission, commission %, GP %, or pay/.test(crmAsk) &&
    /Quotes are status and \$ only/.test(crmAsk)
);
check(
  "CRM quotes UI / Help / tools have zero commission copy",
  />Status</.test(quotesTable) &&
    />\$</.test(quotesTable) &&
    !/>GP</.test(quotesTable) &&
    !/commission/i.test(quotesTable + quotesList + quotesClient + quoteDetail + soDetail + crmAskTools + helpQuotes + helpOverview) &&
    !/GP %/.test(quotesTable + quotesList + quotesClient + quoteDetail + soDetail + helpQuotes + helpOverview) &&
    !/GP \//.test(quotesTable + quoteDetail + soDetail) &&
    !/moneySql\("gp_2"/.test(quoteTruth) &&
    !/soMoneySql\("gp_pct"/.test(quoteTruth) &&
    !/gp2:/.test(quoteTruthModel)
);

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("CRM Ask Mike check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
