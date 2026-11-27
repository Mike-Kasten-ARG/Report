"use client";

import { useEffect } from "react";

export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(
    function () {
      const t = window.setTimeout(onDone, 2800);
      return function () {
        window.clearTimeout(t);
      };
    },
    [message, onDone]
  );
  return (
    <div className="svc-toast" role="status">
      {message}
    </div>
  );
}
