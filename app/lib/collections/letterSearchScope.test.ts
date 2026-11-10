import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { collectionsBucketLabel } from "./buckets";
import {
  LETTER_SEARCH_EMPTY_MATCH,
  filterLetterCustomers,
  letterSearchCards,
  letterSearchEmptyCopy,
  letterSearchIsActive,
  sumLetterCustomerCards,
} from "./letterSearchScope";

function customer(partial: { id: string; name: string; invoiceCount: number; balance: number }) {
  return partial;
}

const BOOK = [
  customer({ id: "0000189", name: "M.R. ELECTRIC", invoiceCount: 169, balance: 41200.5 }),
  customer({ id: "C100", name: "Acme Supply", invoiceCount: 3, balance: 1250 }),
  customer({ id: "C200", name: "Beta Lighting", invoiceCount: 2, balance: 800.25 }),
];

const BOOK_INVOICES = 4922;
const BOOK_BALANCE = 8180000;

test("Find customer matches name or customer #, trim-insensitive", function () {
  assert.equal(letterSearchIsActive("  "), false);
  assert.equal(letterSearchIsActive("acme"), true);
  assert.equal(filterLetterCustomers(BOOK, "").length, 3);
  assert.equal(filterLetterCustomers(BOOK, "  ").length, 3);
  assert.equal(filterLetterCustomers(BOOK, "electric")[0].id, "0000189");
  assert.equal(filterLetterCustomers(BOOK, "C100")[0].name, "Acme Supply");
  assert.equal(filterLetterCustomers(BOOK, "zzz").length, 0);
});

test("no search keeps whole-book invoice and open-balance cards", function () {
  const filtered = filterLetterCustomers(BOOK, "");
  const cards = letterSearchCards({
    query: "",
    filtered: filtered,
    bookInvoiceCount: BOOK_INVOICES,
    bookBalance: BOOK_BALANCE,
  });
  assert.equal(cards.searchActive, false);
  assert.equal(cards.customerCount, 3);
  assert.equal(cards.invoiceCount, BOOK_INVOICES);
  assert.equal(cards.balance, BOOK_BALANCE);
  assert.notEqual(cards.invoiceCount, sumLetterCustomerCards(BOOK).invoiceCount);
});

test("active search scopes Invoices and Open balance to filtered customers", function () {
  const filtered = filterLetterCustomers(BOOK, "acme");
  const cards = letterSearchCards({
    query: "Acme",
    filtered: filtered,
    bookInvoiceCount: BOOK_INVOICES,
    bookBalance: BOOK_BALANCE,
  });
  assert.equal(cards.searchActive, true);
  assert.equal(cards.customerCount, 1);
  assert.equal(cards.invoiceCount, 3);
  assert.equal(cards.balance, 1250);
});

test("search that matches everyone still uses filtered sums, not book totals", function () {
  const filtered = filterLetterCustomers(BOOK, "e");
  assert.equal(filtered.length, 3);
  const cards = letterSearchCards({
    query: "e",
    filtered: filtered,
    bookInvoiceCount: BOOK_INVOICES,
    bookBalance: BOOK_BALANCE,
  });
  assert.equal(cards.searchActive, true);
  assert.equal(cards.invoiceCount, 174);
  assert.equal(cards.balance, 43250.75);
});

test("search miss zeros the cards instead of leaving whole-book totals", function () {
  const filtered = filterLetterCustomers(BOOK, "nobody-here");
  const cards = letterSearchCards({
    query: "nobody-here",
    filtered: filtered,
    bookInvoiceCount: BOOK_INVOICES,
    bookBalance: BOOK_BALANCE,
  });
  assert.equal(cards.customerCount, 0);
  assert.equal(cards.invoiceCount, 0);
  assert.equal(cards.balance, 0);
});

test("empty copy: matching miss vs truly empty book", function () {
  const allAging = collectionsBucketLabel(null);
  assert.equal(
    letterSearchEmptyCopy({ query: "zzz", bucketLabel: allAging }),
    LETTER_SEARCH_EMPTY_MATCH
  );
  assert.equal(LETTER_SEARCH_EMPTY_MATCH, "No matching customers or invoices.");
  assert.equal(
    letterSearchEmptyCopy({ query: "", bucketLabel: allAging }),
    "No open invoices in all aging. Create a follow-up task with a customer # and date — aging buckets are not required."
  );
  assert.equal(
    letterSearchEmptyCopy({ query: "  ", bucketLabel: collectionsBucketLabel("120+") }),
    "No open invoices in 120+ days. Create a follow-up task with a customer # and date — aging buckets are not required."
  );
});

test("CollectionLettersClient wires search cards and empty copy to the helper", function () {
  const src = readFileSync(join(process.cwd(), "app/collections/letters/CollectionLettersClient.tsx"), "utf8");
  assert.match(src, /filterLetterCustomers/);
  assert.match(src, /letterSearchCards/);
  assert.match(src, /letterSearchEmptyCopy/);
  assert.doesNotMatch(src, /compactCount\(invoiceCount\)/);
  assert.doesNotMatch(src, /compactMoney\(balance\)/);
  assert.doesNotMatch(src, /No open invoices in \{collectionsBucketLabel/);
});
