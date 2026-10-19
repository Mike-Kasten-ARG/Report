import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { E2eEnvName, E2eUserKey, E2eViewId } from "../env";
import { readBatch, readE2eEnv, readScreenshotDir } from "../env";

export type ScreenshotNameParts = {
  batch?: string;
  env?: E2eEnvName;
  user: E2eUserKey;
  view: E2eViewId;
  slug: string;
  viewport: number;
};

export function screenshotBasename(parts: ScreenshotNameParts): string {
  const batch = parts.batch || readBatch();
  const envName = parts.env || readE2eEnv();
  return (
    "cc-" +
    batch +
    "-" +
    envName +
    "-" +
    parts.user +
    "-" +
    parts.view +
    "-" +
    parts.slug +
    "-" +
    parts.viewport
  );
}

export function artifactPath(basename: string, ext: string): string {
  return join(readScreenshotDir(), basename + ext);
}

export function ensureArtifactDir(filePath: string): void {
  mkdirSync(dirname(filePath), { recursive: true });
}

export type ApiHarEntry = {
  startedDateTime: string;
  request: { method: string; url: string };
  response: { status: number };
};

export function writeConsoleLog(basename: string, lines: string[]): string {
  const dest = artifactPath(basename, ".console.txt");
  ensureArtifactDir(dest);
  writeFileSync(dest, lines.join("\n"));
  return dest;
}

export function writeHar(basename: string, entries: ApiHarEntry[]): string {
  const dest = artifactPath(basename, ".har");
  ensureArtifactDir(dest);
  const har = {
    log: {
      version: "1.2",
      creator: { name: "askmike-e2e", version: "B14" },
      entries: entries.map(function (entry) {
        return {
          startedDateTime: entry.startedDateTime,
          request: {
            method: entry.request.method,
            url: entry.request.url,
            headers: [],
          },
          response: {
            status: entry.response.status,
            statusText: "",
            headers: [],
            content: { size: 0, mimeType: "application/json" },
          },
          timings: { send: 0, wait: 0, receive: 0 },
        };
      }),
    },
  };
  writeFileSync(dest, JSON.stringify(har, null, 2));
  return dest;
}
