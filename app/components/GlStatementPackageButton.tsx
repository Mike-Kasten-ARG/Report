"use client";

import { useState } from "react";

function filenameFromDisposition(header: string | null, fallback: string) {
  const raw = String(header || "");
  const quoted = /filename="([^"]+)"/i.exec(raw);
  if (quoted && quoted[1]) return quoted[1];
  const plain = /filename=([^;]+)/i.exec(raw);
  if (plain && plain[1]) return plain[1].trim().replace(/^["']|["']$/g, "");
  return fallback;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || "financial-statements.pdf";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 1000);
}

function packageHref(querySuffix: string, format?: "pdf" | "xlsx") {
  const params = new URLSearchParams(
    querySuffix && querySuffix.charAt(0) === "?" ? querySuffix.slice(1) : querySuffix || ""
  );
  params.delete("kind");
  params.delete("format");
  if (format === "xlsx") params.set("format", "xlsx");
  const qs = params.toString();
  return "/api/gl/statements/package" + (qs ? "?" + qs : "");
}

function isXlsxType(type: string) {
  return (
    type.indexOf("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") >= 0 ||
    type.indexOf("application/vnd.ms-excel") >= 0 ||
    type.indexOf("application/octet-stream") >= 0
  );
}

export default function GlStatementPackageButton({
  querySuffix,
  className = "",
}: {
  querySuffix: string;
  className?: string;
}) {
  const [busy, setBusy] = useState<"pdf" | "xlsx" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onClick(format: "pdf" | "xlsx") {
    setBusy(format);
    setError(null);
    try {
      const accept =
        format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json"
          : "application/pdf, application/json";
      const res = await fetch(packageHref(querySuffix, format), {
        headers: { Accept: accept },
      });
      const type = String(res.headers.get("content-type") || "").toLowerCase();
      if (format === "pdf" && type.indexOf("application/pdf") >= 0) {
        const blob = await res.blob();
        if (!blob || !blob.size) {
          setError("The statements PDF package was empty. Nothing was downloaded.");
          return;
        }
        downloadBlob(blob, filenameFromDisposition(res.headers.get("content-disposition"), "financial-statements.pdf"));
        return;
      }
      if (format === "xlsx" && isXlsxType(type) && res.ok) {
        const blob = await res.blob();
        if (!blob || !blob.size) {
          setError("The statements Excel package was empty. Nothing was downloaded.");
          return;
        }
        downloadBlob(
          blob,
          filenameFromDisposition(res.headers.get("content-disposition"), "financial-statements.xlsx")
        );
        return;
      }
      const body = await res.json().catch(function () {
        return null;
      });
      setError(
        (body && body.error) ||
          (res.status === 401
            ? "Sign in to download the statements package."
            : "Could not build the statements package for this period.")
      );
    } catch (err: any) {
      setError(err && err.message ? err.message : "Could not download the statements package.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={"flex flex-col items-end gap-1 " + className}>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          data-testid="gl-statement-xlsx-package"
          className="ui-btn disabled:opacity-60"
          disabled={!!busy}
          aria-busy={busy === "xlsx"}
          onClick={function () {
            onClick("xlsx");
          }}
        >
          {busy === "xlsx" ? "Building Excel…" : "Download Excel package"}
        </button>
        <button
          type="button"
          data-testid="gl-statement-pdf-package"
          className="ui-btn-primary disabled:opacity-60"
          disabled={!!busy}
          aria-busy={busy === "pdf"}
          onClick={function () {
            onClick("pdf");
          }}
        >
          {busy === "pdf" ? "Building PDF…" : "Download PDF package"}
        </button>
      </div>
      {error ? (
        <p data-testid="gl-statement-pdf-package-error" role="alert" className="max-w-xs text-right text-xs text-rose-300">
          {error}
        </p>
      ) : null}
    </div>
  );
}
