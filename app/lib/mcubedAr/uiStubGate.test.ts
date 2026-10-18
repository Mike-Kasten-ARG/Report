import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMcubedArUiStubAllowed } from "./uiStubGate";

const clientSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "client.ts"), "utf8");

test("AR UI stub is allowed in local and test, never in production", function () {
  assert.equal(isMcubedArUiStubAllowed({ NODE_ENV: "test" }), true);
  assert.equal(isMcubedArUiStubAllowed({ NODE_ENV: "development" }), true);
  assert.equal(isMcubedArUiStubAllowed({ NODE_ENV: "production" }), false);
  assert.equal(isMcubedArUiStubAllowed({ NODE_ENV: "production", VERCEL_ENV: "production" }), false);
  assert.equal(isMcubedArUiStubAllowed({ NODE_ENV: "production", NEXT_PUBLIC_VERCEL_ENV: "production" }), false);
});

test("AR UI stub is allowed on Vercel preview even when NODE_ENV is production", function () {
  assert.equal(isMcubedArUiStubAllowed({ NODE_ENV: "production", VERCEL_ENV: "preview" }), true);
  assert.equal(isMcubedArUiStubAllowed({ NODE_ENV: "production", NEXT_PUBLIC_VERCEL_ENV: "preview" }), true);
  assert.equal(
    isMcubedArUiStubAllowed({ NODE_ENV: "production", NEXT_PUBLIC_VERCEL_ENV: "preview", VERCEL_ENV: "production" }),
    true
  );
});

test("browser client does not statically import the sample-data stub", function () {
  assert.match(clientSrc, /isMcubedArUiStubAllowed/);
  assert.match(clientSrc, /import\("\.\/uiStub"\)/);
  assert.doesNotMatch(clientSrc, /import \{[^}]*mcubedArUiStub[^}]*\} from ["']\.\/uiStub["']/);
});
