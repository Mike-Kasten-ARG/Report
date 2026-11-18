/**
 * Typed Collections client errors. Routes map these to 4xx; unknown throws
 * stay 500 via internalErrorResponse. Do not regex message text for status.
 */

export class CollectionsClientError extends Error {
  readonly status: number;
  readonly name = "CollectionsClientError";
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function collectionsClientError(status: number, message: string): CollectionsClientError {
  return new CollectionsClientError(status, message);
}

export function isCollectionsClientError(value: unknown): value is CollectionsClientError {
  if (value instanceof CollectionsClientError) return true;
  if (!value || typeof value !== "object") return false;
  const row = value as { name?: unknown; status?: unknown };
  return row.name === "CollectionsClientError" && typeof row.status === "number";
}
