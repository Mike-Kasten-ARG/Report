import { existsSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";

function findRepoRoot(): string {
  const cwd = process.cwd();
  if (existsSync(join(cwd, "package.json")) && existsSync(join(cwd, "e2e"))) return cwd;
  const parent = resolve(cwd, "..");
  if (existsSync(join(parent, "package.json")) && existsSync(join(parent, "e2e"))) return parent;
  return cwd;
}

export const REPO_ROOT = findRepoRoot();
export const E2E_DIR = join(REPO_ROOT, "e2e");

export function resolveRepoPath(path: string): string {
  if (!path) return REPO_ROOT;
  if (isAbsolute(path)) return path;
  return join(REPO_ROOT, path);
}
