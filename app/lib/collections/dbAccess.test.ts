import test from "node:test";
import assert from "node:assert/strict";
import {
  collectionsEnsureCreated,
  collectionsSetupErrorMessage,
  collectionsSetupHttpStatus,
  collectionsSqlState,
  collectionsTablesReadable,
  collectionsWrappedSetupError,
  isCollectionsMissingColumn,
  isCollectionsMissingRelation,
  isCollectionsPermissionError,
  isCollectionsReadDegrade,
  isCollectionsSetupClassified,
  parseMissingColumnName,
  wrapCollectionsDb,
} from "./dbAccess";

function dbError(message: string, code?: string) {
  const err = new Error(message) as Error & { code?: string };
  if (code) err.code = code;
  return err;
}
import { collectionsDbSetupError } from "./promisesSchema";

test("permission denied is distinct from missing relation", function () {
  assert.equal(isCollectionsPermissionError(new Error("permission denied for table collection_promises")), true);
  assert.equal(isCollectionsPermissionError(new Error("relation collection_promises does not exist")), false);
  assert.equal(isCollectionsMissingRelation(new Error("relation collection_promises does not exist")), true);
  assert.equal(isCollectionsMissingRelation(new Error("permission denied for schema public")), false);
});

test("column does not exist is not a missing table", function () {
  const noteType = new Error('column "note_type" does not exist');
  const promiseId = new Error('column "promise_id" does not exist');
  const invoiceIds = new Error('column "invoice_ids" does not exist');
  assert.equal(isCollectionsMissingColumn(noteType), true);
  assert.equal(isCollectionsMissingColumn(promiseId), true);
  assert.equal(isCollectionsMissingColumn(invoiceIds), true);
  assert.equal(isCollectionsMissingRelation(noteType), false);
  assert.equal(isCollectionsMissingRelation(promiseId), false);
  assert.equal(isCollectionsMissingRelation(invoiceIds), false);
  assert.equal(parseMissingColumnName(noteType), "note_type");
  assert.equal(parseMissingColumnName(promiseId), "promise_id");
  assert.equal(parseMissingColumnName(invoiceIds), "invoice_ids");
});

test("missing column on .cause is still a missing column", function () {
  const wrapped = new Error("TODO(backend): ALTER missing column note_type") as Error & { cause?: unknown };
  wrapped.cause = new Error('column "note_type" does not exist');
  assert.equal(isCollectionsMissingColumn(wrapped), true);
  assert.equal(isCollectionsMissingRelation(wrapped), false);

  const loop = new Error("loop") as Error & { cause?: unknown };
  loop.cause = loop;
  assert.equal(isCollectionsMissingColumn(loop), false);

  const outer = new Error("TODO(backend): setup") as Error & { cause?: unknown };
  const col = new Error('column "collector_label" does not exist') as Error & { cause?: unknown };
  outer.cause = col;
  col.cause = outer;
  assert.equal(isCollectionsMissingColumn(outer), true);
});

test("setup error never returns the raw driver message", function () {
  const todo = "TODO(backend): GRANT SELECT on collection_notes.";
  assert.equal(collectionsSetupErrorMessage(new Error(todo), todo), todo);
  const wrapped = collectionsSetupErrorMessage(
    new Error("permission denied for table collection_notes"),
    todo
  );
  assert.equal(wrapped, todo);
  assert.equal(wrapped.indexOf("permission denied") < 0, true);
  const raw = collectionsSetupErrorMessage(
    new Error('relation "zz_sentinel_c" does not exist SELECT customerId amount required'),
    todo
  );
  assert.equal(raw, todo);
  assert.equal(raw.indexOf("zz_sentinel_c") < 0, true);
});

test("setup HTTP status is 503 for GRANT/DDL, 500 otherwise", function () {
  assert.equal(collectionsSetupHttpStatus("TODO(backend): create public.collection_promises"), 503);
  assert.equal(collectionsSetupHttpStatus("permission denied for table collection_notes"), 503);
  assert.equal(collectionsSetupHttpStatus("customerId is required"), 500);
});

test("readable probe skips DDL when SELECT works", async function () {
  const readable = await collectionsTablesReadable(async function () {
    return 1;
  }, function () {
    return "TODO(backend): should not run";
  });
  assert.equal(readable, true);
});

test("readable probe returns false when the table is missing so CREATE can be attempted", async function () {
  const readable = await collectionsTablesReadable(
    async function () {
      throw new Error('relation "collection_promises" does not exist');
    },
    function () {
      return "TODO(backend): unused";
    }
  );
  assert.equal(readable, false);
});

test("readable probe throws an honest GRANT error when SELECT is denied", async function () {
  await assert.rejects(
    function () {
      return collectionsTablesReadable(
        async function () {
          throw new Error("permission denied for table collection_promises");
        },
        function (e) {
          return collectionsSetupErrorMessage(e, "TODO(backend): GRANT SELECT on collection_promises.");
        }
      );
    },
    function (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return msg.indexOf("TODO(backend)") === 0 && msg.indexOf("permission denied") < 0;
    }
  );
});

test("readable probe throws ALTER setup error when a required column is missing", async function () {
  await assert.rejects(
    function () {
      return collectionsTablesReadable(
        async function () {
          throw new Error('column "note_type" does not exist');
        },
        collectionsDbSetupError
      );
    },
    function (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return (
        msg.indexOf("TODO(backend): ALTER missing column note_type") === 0 &&
        msg.toLowerCase().indexOf("create public.collection") < 0
      );
    }
  );
});

test("wrapCollectionsDb maps permission denied onto the setup message", async function () {
  await assert.rejects(
    function () {
      return wrapCollectionsDb(
        async function () {
          throw new Error("permission denied for table collection_letter_assignments");
        },
        function (e) {
          return collectionsSetupErrorMessage(
            e,
            "TODO(backend): GRANT SELECT/INSERT on collection_letter_assignments."
          );
        }
      );
    },
    function (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return msg === "TODO(backend): GRANT SELECT/INSERT on collection_letter_assignments." && msg.indexOf("permission denied") < 0;
    }
  );
});

test("wrapCollectionsDb maps missing column onto collectionsDbSetupError ALTER copy", async function () {
  await assert.rejects(
    function () {
      return wrapCollectionsDb(async function () {
        throw new Error('column "promise_id" does not exist');
      }, collectionsDbSetupError);
    },
    function (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return (
        msg.indexOf("TODO(backend): ALTER missing column promise_id") === 0 &&
        msg.toLowerCase().indexOf("create public.collection") < 0
      );
    }
  );
});

test("read degrade is undefined-table (42P01 or message), not TODO prefix or 42501/42703", function () {
  assert.equal(isCollectionsReadDegrade(dbError('relation "collection_assignments" does not exist', "42P01")), true);
  const wrappedMissing = collectionsWrappedSetupError(function () {
    return "TODO(backend): create public.collection_assignments";
  }, dbError('relation "collection_assignments" does not exist', "42P01"));
  assert.equal(isCollectionsReadDegrade(wrappedMissing), true);
  assert.equal(wrappedMissing.code, "42P01");

  assert.equal(isCollectionsReadDegrade(dbError("permission denied for table collection_assignments", "42501")), false);
  assert.equal(isCollectionsReadDegrade(dbError('column "collector_label" does not exist', "42703")), false);
  assert.equal(isCollectionsReadDegrade(new Error("TODO(backend): GRANT SELECT on collection_assignments.")), false);
  assert.equal(isCollectionsReadDegrade(new Error("Connection terminated unexpectedly")), false);
  assert.equal(isCollectionsReadDegrade(new Error('relation "collection_assignments" does not exist')), true);
  const wrappedNoCode = collectionsWrappedSetupError(function () {
    return "TODO(backend): create public.collection_assignments";
  }, new Error('relation "collection_assignments" does not exist'));
  assert.equal(isCollectionsReadDegrade(wrappedNoCode), true);
  assert.equal(isCollectionsReadDegrade(new Error("permission denied for table collection_assignments")), false);
});

test("wrapCollectionsDb keeps NeonDbError SQLSTATE on the wrapped TODO throw", async function () {
  const col = dbError('column "collector_label" does not exist', "42703");
  await assert.rejects(
    function () {
      return wrapCollectionsDb(async function () {
        throw col;
      }, function () {
        return "TODO(backend): ALTER missing column collector_label";
      });
    },
    function (err: unknown) {
      const wrapped = err as Error & { code?: string };
      assert.equal(collectionsSqlState(err), "42703");
      assert.equal(wrapped.code, "42703");
      assert.equal(wrapped.message.indexOf("TODO(backend)") === 0, true);
      assert.equal(String(wrapped.message).indexOf("does not exist") < 0, true);
      return true;
    }
  );
});

test("collectionsEnsureCreated degrades when CREATE is denied on a missing table", async function () {
  const present = await collectionsEnsureCreated(
    async function () {
      throw dbError('relation "collection_assignments" does not exist', "42P01");
    },
    async function () {
      throw dbError("permission denied for schema public", "42501");
    },
    function () {
      return "TODO(backend): create public.collection_assignments";
    }
  );
  assert.equal(present, false);
});

test("wrapCollectionsDb does not map connection or syntax errors onto setup copy", async function () {
  const conn = new Error("Connection terminated unexpectedly");
  await assert.rejects(
    function () {
      return wrapCollectionsDb(async function () {
        throw conn;
      }, function () {
        return "TODO(backend): unused";
      });
    },
    function (err: unknown) {
      assert.equal(err, conn);
      assert.equal(isCollectionsSetupClassified(err), false);
      return true;
    }
  );
  const syn = dbError('syntax error at or near "SELECT"', "42601");
  await assert.rejects(
    function () {
      return wrapCollectionsDb(async function () {
        throw syn;
      }, function () {
        return "TODO(backend): unused";
      });
    },
    function (err: unknown) {
      assert.equal(err, syn);
      assert.equal(isCollectionsSetupClassified(err), false);
      return true;
    }
  );
});

test("collectionsEnsureCreated degrades when CREATE is denied with no .code", async function () {
  const present = await collectionsEnsureCreated(
    async function () {
      throw new Error('relation "collection_assignments" does not exist');
    },
    async function () {
      throw new Error("permission denied for schema public");
    },
    function () {
      return "TODO(backend): create public.collection_assignments";
    }
  );
  assert.equal(present, false);
});

test("collectionsEnsureCreated is true when the probe SELECT works", async function () {
  let created = false;
  const present = await collectionsEnsureCreated(
    async function () {
      return 1;
    },
    async function () {
      created = true;
    },
    function () {
      return "TODO(backend): unused";
    }
  );
  assert.equal(present, true);
  assert.equal(created, false);
});
