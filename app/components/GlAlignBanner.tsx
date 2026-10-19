"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { GL_ALIGN_BANNER } from "../lib/glCopy";
import { useGlQuery } from "../lib/useGlQuery";

export default function GlAlignBanner() {
  const pathname = usePathname() || "";
  const query = useGlQuery();
  const [banner, setBanner] = useState<string | null>(null);
  const skipCashFlow = pathname.indexOf("/gl-dash/cash-flow") === 0;

  useEffect(
    function () {
      if (skipCashFlow) {
        setBanner(null);
        return;
      }
      let cancelled = false;
      fetch("/api/gl/alignment" + query.suffix)
        .then(function (res) {
          return res.json();
        })
        .then(function (data) {
          if (cancelled) return;
          const show = !!(data && (data.glAlignBanner || data.glsAlign === false));
          setBanner(show ? GL_ALIGN_BANNER : null);
        })
        .catch(function () {
          if (!cancelled) setBanner(null);
        });
      return function () {
        cancelled = true;
      };
    },
    [query.suffix, skipCashFlow]
  );

  if (!banner) return null;
  return (
    <div
      data-testid="gl-align-banner"
      role="alert"
      className="mb-4 rounded-lg border border-amber-500/50 bg-amber-950/40 px-4 py-3 text-sm font-medium text-amber-100"
    >
      {banner}
    </div>
  );
}
