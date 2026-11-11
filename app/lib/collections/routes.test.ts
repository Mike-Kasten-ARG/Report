import test from "node:test";
import assert from "node:assert/strict";
import {
  COLLECTIONS_AGING_HREF,
  COLLECTIONS_HOME_HREF,
  COLLECTIONS_LANDING_HREF,
  COLLECTIONS_LETTERS_HREF,
  COLLECTIONS_LETTER_TYPES_HREF,
  COLLECTIONS_LETTERHEAD_HREF,
  COLLECTIONS_MANAGER_STRIP_HREF,
  COLLECTIONS_NAV,
  COLLECTIONS_COLLECTORS_HREF,
  COLLECTIONS_NOTES_HREF,
  COLLECTIONS_OVER_PROMISE_API,
  COLLECTIONS_OVER_PROMISE_HREF,
  COLLECTIONS_TASK_LIST_HREF,
  collectionsLettersHref,
  collectionsLettersWorkHref,
  collectionsNotesHref,
  collectionsNavActive,
  customer360Href,
  isCollectionsLandingPath,
  isLetterBucketId,
  letterBucketFromSearch,
  LETTER_BUCKET_IDS,
} from "./routes";

test("manager strip mounts on Homepage and Task List routes", function () {
  assert.equal(COLLECTIONS_HOME_HREF, "/collections/homepage");
  assert.equal(COLLECTIONS_TASK_LIST_HREF, "/collections/task-list");
  assert.equal(COLLECTIONS_MANAGER_STRIP_HREF, "/api/collections/manager-strip");
});

test("Collections nav is Home, Homepage (Aging), Task List, Collectors, Exceeding promise, Letters, Letter types, Document settings, and Notes", function () {
  assert.deepEqual(
    COLLECTIONS_NAV.map(function (item) {
      return { id: item.id, name: item.name, path: item.path };
    }),
    [
      { id: "home", name: "Home", path: "/collections" },
      { id: "homepage", name: "Homepage (Aging)", path: "/collections/homepage" },
      { id: "task-list", name: "Task List", path: "/collections/task-list" },
      { id: "collectors", name: "Collectors", path: "/collections/collectors" },
      { id: "over-promise", name: "Exceeding promise", path: "/collections/over-promise" },
      { id: "letters", name: "Letters", path: "/collections/letters" },
      { id: "letter-types", name: "Letter types", path: "/collections/letter-types" },
      { id: "letterhead", name: "Document settings", path: "/collections/letterhead" },
      { id: "notes", name: "Notes", path: "/collections/notes" },
    ]
  );
  assert.equal(COLLECTIONS_LANDING_HREF, "/collections");
  assert.equal(COLLECTIONS_AGING_HREF, "/collections/homepage");
  assert.equal(COLLECTIONS_OVER_PROMISE_HREF, "/collections/over-promise");
  assert.equal(COLLECTIONS_OVER_PROMISE_API, "/api/collections/over-promise");
  assert.equal(COLLECTIONS_HOME_HREF, "/collections/homepage");
  assert.equal(COLLECTIONS_TASK_LIST_HREF, "/collections/task-list");
  assert.equal(COLLECTIONS_LETTERS_HREF, "/collections/letters");
  assert.equal(COLLECTIONS_LETTER_TYPES_HREF, "/collections/letter-types");
  assert.equal(COLLECTIONS_LETTERHEAD_HREF, "/collections/letterhead");
  assert.equal(COLLECTIONS_NOTES_HREF, "/collections/notes");
  assert.equal(COLLECTIONS_COLLECTORS_HREF, "/collections/collectors");
  assert.equal(collectionsNotesHref({ customer: "C1", name: "Acme", type: "call_log" }), "/collections/notes?customer=C1&name=Acme&type=call_log");
  assert.equal(collectionsNotesHref(), "/collections/notes");
});

test("letter drills encode bucket on /collections/letters", function () {
  assert.deepEqual(LETTER_BUCKET_IDS.slice(), ["current", "1-30", "30-60", "60-90", "90-120", "120+"]);
  assert.equal(collectionsLettersHref(), "/collections/letters");
  assert.equal(collectionsLettersHref("current"), "/collections/letters?bucket=current");
  assert.equal(collectionsLettersHref("1-30"), "/collections/letters?bucket=1-30");
  assert.equal(collectionsLettersHref("120+"), "/collections/letters?bucket=120%2B");
  assert.equal(
    collectionsLettersWorkHref({ bucket: "90-120", customerId: "C9" }),
    "/collections/letters?bucket=90-120&customer=C9"
  );
  assert.equal(collectionsLettersWorkHref({ customerId: "1001" }), "/collections/letters?customer=1001");
  assert.equal(isLetterBucketId("90-120"), true);
  assert.equal(isLetterBucketId("current"), true);
  assert.equal(isLetterBucketId("0-30"), false);
  assert.equal(letterBucketFromSearch({ bucket: "30-60" }), "30-60");
  assert.equal(letterBucketFromSearch({ bucket: ["120+", "0-30"] }), "120+");
  assert.equal(letterBucketFromSearch({}), "");
});

test("Collections re-exports Customer 360 deep links for Task List and Letters", function () {
  assert.equal(customer360Href({ customerKey: "1001" }), "/mikes-360/customer?customer=1001");
  assert.equal(customer360Href({ customerId: "C9" }), "/mikes-360/customer?customer=C9");
});

test("Collections nav active matching does not bleed across sibling routes", function () {
  assert.equal(isCollectionsLandingPath("/collections"), true);
  assert.equal(isCollectionsLandingPath("/collections/"), true);
  assert.equal(isCollectionsLandingPath("/collections/homepage"), false);
  assert.equal(collectionsNavActive("/collections", COLLECTIONS_LANDING_HREF), true);
  assert.equal(collectionsNavActive("/collections/homepage", COLLECTIONS_LANDING_HREF), false);
  assert.equal(collectionsNavActive("/collections/task-list", COLLECTIONS_LANDING_HREF), false);
  assert.equal(collectionsNavActive("/collections/homepage", COLLECTIONS_HOME_HREF), true);
  assert.equal(collectionsNavActive("/collections/task-list", COLLECTIONS_HOME_HREF), false);
  assert.equal(collectionsNavActive("/collections/letters", COLLECTIONS_HOME_HREF), false);
  assert.equal(collectionsNavActive("/collections/task-list", COLLECTIONS_TASK_LIST_HREF), true);
  assert.equal(collectionsNavActive("/collections/homepage", COLLECTIONS_TASK_LIST_HREF), false);
  assert.equal(collectionsNavActive("/collections/letters", COLLECTIONS_LETTERS_HREF), true);
  assert.equal(collectionsNavActive("/collections/letters/preview", COLLECTIONS_LETTERS_HREF), true);
  assert.equal(collectionsNavActive("/collections/letter-types", COLLECTIONS_LETTERS_HREF), false);
  assert.equal(collectionsNavActive("/collections/letter-types", COLLECTIONS_LETTER_TYPES_HREF), true);
  assert.equal(collectionsNavActive("/collections/letters", COLLECTIONS_LETTER_TYPES_HREF), false);
  assert.equal(collectionsNavActive("/collections/letterhead", COLLECTIONS_LETTERHEAD_HREF), true);
  assert.equal(collectionsNavActive("/collections/letterhead", COLLECTIONS_LETTER_TYPES_HREF), false);
  assert.equal(collectionsNavActive("/collections/letter-types", COLLECTIONS_LETTERHEAD_HREF), false);
  assert.equal(collectionsNavActive("/collections/notes", COLLECTIONS_NOTES_HREF), true);
  assert.equal(collectionsNavActive("/collections/notes", COLLECTIONS_LETTERS_HREF), false);
  assert.equal(collectionsNavActive("/collections/letters", COLLECTIONS_NOTES_HREF), false);
  assert.equal(collectionsNavActive("/collections/over-promise", COLLECTIONS_OVER_PROMISE_HREF), true);
  assert.equal(collectionsNavActive("/collections/over-promise", COLLECTIONS_TASK_LIST_HREF), false);
  assert.equal(collectionsNavActive("/collections/task-list", COLLECTIONS_OVER_PROMISE_HREF), false);
  assert.equal(collectionsNavActive("/collections/collectors", COLLECTIONS_COLLECTORS_HREF), true);
  assert.equal(collectionsNavActive("/collections/collectors", COLLECTIONS_TASK_LIST_HREF), false);
  assert.equal(collectionsNavActive("/collections/task-list", COLLECTIONS_COLLECTORS_HREF), false);
});
