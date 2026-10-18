import { NextResponse } from "next/server";
import { isUuid } from "../askSaved/ids";
import { ArHttpError } from "./errors";

function errCode(err: unknown): string {
  if (!err || typeof err !== "object") return "";
  const rec = err as { code?: unknown; cause?: { code?: unknown } };
  return String(rec.code || (rec.cause && rec.cause.code) || "");
}

function errMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) return String((err as { message?: unknown }).message || "");
  return String(err || "");
}

function isInvalidUuidError(err: unknown): boolean {
  if (errCode(err) === "22P02") return true;
  return /invalid input syntax for type uuid/i.test(errMessage(err));
}

export function arErrorResponse(err: unknown): NextResponse {
  if (err instanceof ArHttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (isInvalidUuidError(err)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  console.error("[mcubed-ar]", err);
  return NextResponse.json({ error: "Request failed" }, { status: 500 });
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(function () {
    return {};
  });
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  return body as Record<string, unknown>;
}

export function idFromParams(params: { id?: string } | undefined): string {
  const id = String((params && params.id) || "").trim();
  if (!isUuid(id)) throw new ArHttpError(404, "Not found");
  return id;
}
