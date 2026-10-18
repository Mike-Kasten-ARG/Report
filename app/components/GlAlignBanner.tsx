"use client";

import { useEffect, useState } from "react";
import { useGlQuery } from "../lib/useGlQuery";

const BANNER = "GLs do not align please use single tenant";

export default function GlAlignBanner() {
  const query = useGlQuery();
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(
    function () {
      let cancelled = false;
      fetch("/api/gl/alignment" + query.suffix)
        .then(function (res) {
          return res.json();
        })
        .then(function (data) {
          if (cancelled) return;
          const text = data && (data.glAlignBanner || (data.glsAlign === false ? BANNER : null));
          setBanner(text ? BANNER : null);
        })
        .catch(function () {
          if (!cancelled) setBanner(null);
        });
      return function () {
        cancelled = true;
      };
    },
    [query.suffix]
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
