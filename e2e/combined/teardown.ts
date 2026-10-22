import { rmSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "../paths";

/** Drop storage-state files so credentials never linger on disk after the run. */
export function deleteAuthDir(): void {
  rmSync(join(REPO_ROOT, "e2e/.auth"), { recursive: true, force: true });
}

export default async function globalTeardown(): Promise<void> {
  deleteAuthDir();
}
