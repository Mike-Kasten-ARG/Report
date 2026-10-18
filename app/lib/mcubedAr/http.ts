import { NextResponse } from "next/server";
import { ArHttpError } from "./errors";

export function arErrorResponse(err: unknown): NextResponse {
  if (err instanceof ArHttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  const msg = err && typeof err === "object" && "message" in err ? String((err as { message?: unknown }).message) : "";
  return NextResponse.json({ error: msg || "Request failed" }, { status: 400 });
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(function () {
    return {};
  });
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  return body as Record<string, unknown>;
}

export function idFromParams(params: { id?: string } | undefined): string {
  return String((params && params.id) || "").trim();
}
