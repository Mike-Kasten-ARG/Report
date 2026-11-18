/**
 * Typed client errors. Routes map these to 4xx; unknown throws stay 500.
 * Do not regex message text for status.
 */

export class ClientError extends Error {
  readonly status: number;
  readonly name = "ClientError";
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function clientError(status: number, message: string): ClientError {
  return new ClientError(status, message);
}

export function isClientError(value: unknown): value is ClientError {
  if (value instanceof ClientError) return true;
  if (!value || typeof value !== "object") return false;
  const row = value as { name?: unknown; status?: unknown };
  return row.name === "ClientError" && typeof row.status === "number";
}
