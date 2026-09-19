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

function packageHref(querySuffix: string) {
  const params = new URLSearchParams(
    querySuffix && querySuffix.charAt(0) === "?" ? querySuffix.slice(1) : querySuffix || ""
  );
  params.delete("kind");
  params.delete("format");
  const qs = params.toString();
  return "/api/gl/statements/package" + (qs ? "?" + qs : "");
}

export default function GlStatementPackageButton({
  querySuffix,
  className = "",
}: {
  querySuffix: string;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(packageHref(querySuffix), {
        headers: { Accept: "application/pdf, application/json" },
      });
      const type = String(res.headers.get("content-type") || "").toLowerCase();
      if (type.indexOf("application/pdf") >= 0) {
        const blob = await res.blob();
        if (!blob || !blob.size) {
          setError("The statements PDF package was empty. Nothing was downloaded.");
          return;
        }
        downloadBlob(blob, filenameFromDisposition(res.headers.get("content-disposition"), "financial-statements.pdf"));
        return;
      }
      const body = await res.json().catch(function () {
        return null;
      });
      setError(
        (body && body.error) ||
          (res.status === 401
            ? "Sign in to download the statements PDF package."
            : "Could not build the statements PDF package for this period.")
      );
    } catch (err: any) {
      setError(err && err.message ? err.message : "Could not download the statements PDF package.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={"flex flex-col items-end gap-1 " + className}>
      <button
        type="button"
        data-testid="gl-statement-pdf-package"
        className="ui-btn-primary disabled:opacity-60"
        disabled={busy}
        aria-busy={busy}
        onClick={onClick}
      >
        {busy ? "Building PDF…" : "Download PDF package"}
      </button>
      {error ? (
        <p data-testid="gl-statement-pdf-package-error" role="alert" className="max-w-xs text-right text-xs text-rose-300">
          {error}
        </p>
      ) : null}
    </div>
  );
}
