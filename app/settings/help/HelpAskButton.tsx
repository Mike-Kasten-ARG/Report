"use client";

import type { ReactNode } from "react";
import { openAskMike } from "../../lib/askMikeOpen";

export default function HelpAskButton({
  question,
  predict,
  children,
}: {
  question?: string;
  predict?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={function () {
        openAskMike(question || "", { predict: !!predict });
      }}
      className="ui-btn-primary px-3"
    >
      {children}
    </button>
  );
}
