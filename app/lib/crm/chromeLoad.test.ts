import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CRM_ACCOUNTS_FULL_LIMIT,
  CRM_ACCOUNTS_LITE_LIMIT,
  CRM_CONTACTS_LITE_PAGE_SIZE,
  CRM_QUOTES_FULL_LIMIT,
  CRM_QUOTES_LITE_LIMIT,
  accountsEmptyCopy,
  activityEmptyCopy,
  contactsEmptyCopy,
  liteTotalGuess,
  parseLiteFlag,
  quotesEmptyCopy,
  sliceLiteList,
} from "./chromeLoad";

const here = dirname(fileURLToPath(import.meta.url));

test("parseLiteFlag treats 1/true/yes as lite", function () {
  assert.equal(parseLiteFlag("1"), true);
  assert.equal(parseLiteFlag("true"), true);
  assert.equal(parseLiteFlag(["YES"]), true);
  assert.equal(parseLiteFlag("0"), false);
  assert.equal(parseLiteFlag(""), false);
  assert.equal(parseLiteFlag(null), false);
});

test("sliceLiteList flags a truncated first page without returning the extra row", function () {
  const rows = [1, 2, 3, 4];
  assert.deepEqual(sliceLiteList(rows, 3), { rows: [1, 2, 3], truncated: true });
  assert.deepEqual(sliceLiteList(rows, 8), { rows: [1, 2, 3, 4], truncated: false });
  assert.deepEqual(sliceLiteList([], CRM_ACCOUNTS_LITE_LIMIT), { rows: [], truncated: false });
});

test("liteTotalGuess enables Next when the lite page was truncated", function () {
  assert.equal(liteTotalGuess(1, CRM_CONTACTS_LITE_PAGE_SIZE, 50, true), 51);
  assert.equal(liteTotalGuess(1, 50, 12, false), 12);
  assert.equal(liteTotalGuess(2, 50, 50, true), 101);
  assert.equal(CRM_ACCOUNTS_LITE_LIMIT < CRM_ACCOUNTS_FULL_LIMIT, true);
});

test("CRM list clients show a timestamp and never leave a blank spinner", function () {
  const accounts = readFileSync(join(here, "../../crm/accounts/AccountsListClient.tsx"), "utf8");
  const contacts = readFileSync(join(here, "../../crm/contacts/CrmContactsClient.tsx"), "utf8");
  const today = readFileSync(join(here, "../../crm/today/CrmTodayClient.tsx"), "utf8");
  const activity = readFileSync(join(here, "../../crm/activity/CrmActivityClient.tsx"), "utf8");
  const field = readFileSync(join(here, "../../crm/today/CrmFieldClient.tsx"), "utf8");
  const quotes = readFileSync(join(here, "../../crm/quotes/QuotesListClient.tsx"), "utf8");
  const quotesPage = readFileSync(join(here, "../../crm/quotes/page.tsx"), "utf8");
  const pending = readFileSync(join(here, "../../components/crm/CrmListPending.tsx"), "utf8");
  assert.match(accounts, /CrmTrust/);
  assert.match(contacts, /CrmTrust/);
  assert.match(today, /CrmTrust/);
  assert.match(activity, /CrmTrust/);
  assert.match(field, /CrmTrust/);
  assert.match(quotes, /CrmTrust/);
  assert.match(quotes, /CrmListPending/);
  assert.match(quotes, /CrmUiError|UiError/);
  assert.match(quotes, /CrmEmptyState/);
  assert.match(quotes, /QuotesConversionPanel/);
  assert.match(quotesPage, /QuotesListClient/);
  assert.doesNotMatch(quotesPage, /listCrmQuotes/);
  assert.match(pending, /Reading the books/);
  assert.doesNotMatch(activity, /UiLoading/);
  assert.doesNotMatch(field, /UiLoading/);
  assert.doesNotMatch(quotes, /UiLoading/);
  assert.equal(CRM_QUOTES_LITE_LIMIT < CRM_QUOTES_FULL_LIMIT, true);
});

test("empty copy distinguishes search miss from a vacant book", function () {
  assert.equal(accountsEmptyCopy("").title, "No accounts yet");
  assert.equal(accountsEmptyCopy("acme").title, "No matching accounts");
  assert.match(accountsEmptyCopy("acme").body, /acme/);
  assert.equal(accountsEmptyCopy("", { owner: "H" }).title, "No matching accounts");
  assert.equal(accountsEmptyCopy("", { scoped: true }).title, "No accounts in this book");
  assert.equal(contactsEmptyCopy({}).title, "No contacts yet");
  assert.equal(contactsEmptyCopy({ filtered: true }).title, "No matching contacts");
  assert.equal(contactsEmptyCopy({ nteCustomerId: "YB-1" }).title, "No contacts on this account");
  assert.equal(activityEmptyCopy().title, "No activity yet");
  assert.equal(quotesEmptyCopy().title, "No quotes yet");
  assert.equal(quotesEmptyCopy({ q: "Q057475" }).title, "No matching quotes");
  assert.match(quotesEmptyCopy({ q: "Q057475" }).body, /Q057475/);
  assert.equal(quotesEmptyCopy({ status: "open" }).title, "No matching quotes");
  assert.equal(quotesEmptyCopy({ owner: "Ct" }).title, "No matching quotes");
  assert.match(quotesEmptyCopy({ owner: "Ct" }).body, /Ct/);
  assert.doesNotMatch(accountsEmptyCopy("").body, /public\.|nte_|crm_/);
  assert.doesNotMatch(contactsEmptyCopy({}).body, /public\.|nte_|crm_/);
  assert.doesNotMatch(contactsEmptyCopy({ nteCustomerId: "YB-1" }).body, /nteCustomerId|public\./);
  assert.doesNotMatch(quotesEmptyCopy().body, /public\.|nte_/);
});
