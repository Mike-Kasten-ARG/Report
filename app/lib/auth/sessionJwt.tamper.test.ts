import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sanitizeJwtTenantSelection } from "./tenantSelection";

const SECRET = "uc8-case46-jwt-tamper-test-secret-32";
const SALT = "authjs.session-token";
const CPG = "11111111-1111-1111-1111-111111111111";
const BF = "22222222-2222-2222-2222-222222222222";
const FOREIGN = "99999999-9999-9999-9999-999999999999";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("case 46: forged, unsigned, or tampered session JWT does not decode", async function () {
  const jwt = await import("@auth/core/jwt");
  async function tryDecode(token: string, secret: string) {
    try {
      return await jwt.decode({ token: token, secret: secret, salt: SALT });
    } catch {
      return null;
    }
  }
  const token = await jwt.encode({
    token: {
      userId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      tenantId: CPG,
      tenantSelection: "all",
      allowedTenantIds: [CPG, BF],
    },
    secret: SECRET,
    salt: SALT,
  });
  const ok = await tryDecode(token, SECRET);
  assert.ok(ok);
  assert.equal(String(ok && ok.tenantId), CPG);

  assert.equal(await tryDecode(token, SECRET + "-x"), null);

  const none =
    Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url") +
    "." +
    Buffer.from(JSON.stringify({ tenantId: FOREIGN, tenantSelection: FOREIGN })).toString("base64url") +
    ".";
  assert.equal(await tryDecode(none, SECRET), null);

  const tampered = token.slice(0, -4) + "dead";
  assert.equal(await tryDecode(tampered, SECRET), null);
});

test("case 46: jwt callback ignores client tenant updates except sanitized membership ids", function () {
  const authConfig = read("auth.config.ts");
  const auth = read("auth.ts");
  assert.match(authConfig, /if \(trigger === "update"\) return token/);
  assert.doesNotMatch(authConfig, /if \("tenantId" in source\)/);
  assert.match(auth, /sanitizeJwtTenantSelection/);
  assert.equal(sanitizeJwtTenantSelection(FOREIGN, [CPG, BF], CPG), CPG);
  assert.equal(sanitizeJwtTenantSelection("none", [CPG, BF], "all"), "all");
});
