import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  applyPreviewAuthUrl,
  configuredAuthUrl,
  hostOf,
  isVercelPreview,
  isVercelProduction,
  previewDeploymentUrl,
  resolvedAuthUrl,
  rewriteAbsoluteAuthUrl,
} from "./authUrl";

const PROD = "https://askmike.tools";
const PREVIEW_HOST = "web-app-data-git-cursor-uc8-mt-scope-m-cubed.vercel.app";
const PREVIEW = "https://" + PREVIEW_HOST;

function snapshotEnv() {
  return {
    AUTH_URL: process.env.AUTH_URL,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    AUTH_TRUST_HOST: process.env.AUTH_TRUST_HOST,
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_URL: process.env.VERCEL_URL,
    VERCEL_BRANCH_URL: process.env.VERCEL_BRANCH_URL,
    VERCEL: process.env.VERCEL,
  };
}

function restoreEnv(prev: ReturnType<typeof snapshotEnv>) {
  const keys = Object.keys(prev) as (keyof typeof prev)[];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = prev[key];
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
}

function setPreviewMismatch() {
  process.env.VERCEL_ENV = "preview";
  process.env.VERCEL = "1";
  process.env.VERCEL_URL = PREVIEW_HOST;
  process.env.VERCEL_BRANCH_URL = PREVIEW_HOST;
  process.env.AUTH_URL = PROD;
  process.env.NEXTAUTH_URL = PROD;
}

test("resolvedAuthUrl keeps prod AUTH_URL on Vercel production", function () {
  const prev = snapshotEnv();
  try {
    process.env.VERCEL_ENV = "production";
    process.env.VERCEL = "1";
    process.env.AUTH_URL = PROD;
    process.env.NEXTAUTH_URL = PROD;
    process.env.VERCEL_URL = PREVIEW_HOST;
    assert.equal(isVercelProduction(), true);
    assert.equal(isVercelPreview(), false);
    assert.equal(configuredAuthUrl(), PROD);
    assert.equal(resolvedAuthUrl(), PROD);
    assert.equal(resolvedAuthUrl(PREVIEW_HOST), PROD);
  } finally {
    restoreEnv(prev);
  }
});

test("resolvedAuthUrl uses VERCEL_BRANCH_URL when preview AUTH_URL points at prod", function () {
  const prev = snapshotEnv();
  try {
    setPreviewMismatch();
    assert.equal(isVercelPreview(), true);
    assert.equal(previewDeploymentUrl(), PREVIEW);
    assert.equal(hostOf(PROD) !== hostOf(PREVIEW), true);
    assert.equal(resolvedAuthUrl(), PREVIEW);
    assert.equal(rewriteAbsoluteAuthUrl("/login"), PREVIEW + "/login");
    assert.equal(rewriteAbsoluteAuthUrl(PROD + "/login"), PREVIEW + "/login");
    applyPreviewAuthUrl();
    assert.equal(process.env.AUTH_URL, PREVIEW);
    assert.equal(process.env.NEXTAUTH_URL, PREVIEW);
    assert.equal(process.env.AUTH_TRUST_HOST, "true");
  } finally {
    restoreEnv(prev);
  }
});

test("applyPreviewAuthUrl is a no-op in production", function () {
  const prev = snapshotEnv();
  try {
    process.env.VERCEL_ENV = "production";
    process.env.AUTH_URL = PROD;
    process.env.NEXTAUTH_URL = PROD;
    process.env.VERCEL_URL = PREVIEW_HOST;
    applyPreviewAuthUrl();
    assert.equal(process.env.AUTH_URL, PROD);
    assert.equal(process.env.NEXTAUTH_URL, PROD);
  } finally {
    restoreEnv(prev);
  }
});

test("auth config trusts the host and applies the preview Auth URL", function () {
  const authConfig = readFileSync(join(process.cwd(), "auth.config.ts"), "utf8");
  const auth = readFileSync(join(process.cwd(), "auth.ts"), "utf8");
  const middleware = readFileSync(join(process.cwd(), "middleware.ts"), "utf8");
  assert.match(authConfig, /trustHost:\s*true/);
  assert.match(authConfig, /applyPreviewAuthUrl/);
  assert.match(authConfig, /rewriteAbsoluteAuthUrl/);
  assert.match(auth, /applyPreviewAuthUrl/);
  assert.match(middleware, /applyPreviewAuthUrl/);
});
