import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET } from "./route";
import { SIGNED_OUT_COOKIE } from "../../../lib/auth/signOutCookies";

function setCookieLines(headers: Headers): string[] {
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const raw = headers.get("set-cookie");
  return raw ? [raw] : [];
}

function responseHeaderBytes(headers: Headers): number {
  let n = 0;
  const cookies = setCookieLines(headers);
  const cookieSeen: Record<string, boolean> = {};
  headers.forEach(function (value, name) {
    if (name.toLowerCase() === "set-cookie") return;
    n += name.length + 2 + value.length + 2;
  });
  for (let i = 0; i < cookies.length; i++) {
    const line = cookies[i];
    if (cookieSeen[line]) continue;
    cookieSeen[line] = true;
    n += "set-cookie".length + 2 + line.length + 2;
  }
  return n;
}

test("(b) GET /api/auth/logout 303s to /login with small expire headers", function () {
  const req = new NextRequest("https://askmike.tools/api/auth/logout", {
    method: "GET",
    headers: {
      cookie: "__Secure-authjs.session-token=sess; mcubed-demo-mode=1",
      host: "askmike.tools",
    },
  });
  const res = GET(req);
  assert.equal(res.status, 303);
  const location = String(res.headers.get("location") || "");
  assert.ok(location.endsWith("/login"), location);
  const bytes = responseHeaderBytes(res.headers);
  assert.ok(bytes < 8 * 1024, "response headers " + bytes + " bytes");
  const lines = setCookieLines(res.headers);
  const joined = lines.join("\n");
  assert.match(joined, /__Secure-authjs\.session-token=; Path=\/; Max-Age=0/);
  assert.match(joined, /__Secure-authjs\.session-token\.2=; Path=\/; Max-Age=0/);
  assert.match(joined, /mcubed-demo-mode=; Path=\/; Max-Age=0/);
  assert.match(joined, new RegExp(SIGNED_OUT_COOKIE + "=1"));
  assert.ok(lines.length < 60, "Set-Cookie count " + lines.length);
});

test("GET /api/auth/logout expires request session-token .0 through .7", function () {
  const parts: string[] = [];
  for (let i = 0; i <= 7; i++) {
    parts.push("__Secure-authjs.session-token." + i + "=chunk" + i);
  }
  const req = new NextRequest("https://askmike.tools/api/auth/logout", {
    method: "GET",
    headers: {
      cookie: parts.join("; "),
      host: "askmike.tools",
    },
  });
  const res = GET(req);
  assert.equal(res.status, 303);
  const bytes = responseHeaderBytes(res.headers);
  assert.ok(bytes < 8 * 1024, "response headers " + bytes + " bytes");
  const joined = setCookieLines(res.headers).join("\n");
  for (let i = 0; i <= 7; i++) {
    assert.match(
      joined,
      new RegExp("__Secure-authjs\\.session-token\\." + i + "=; Path=/; Max-Age=0")
    );
  }
});
