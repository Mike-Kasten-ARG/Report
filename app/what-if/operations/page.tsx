"use client";

import { destForOperationsQuestion, OPERATIONS_EXAMPLES, OPERATIONS_SECTIONS } from "../../lib/whatIf/promptCatalog";
import { WhatIfPromptPage } from "../WhatIfPromptPage";

export default function WhatIfOperationsPromptsPage() {
  return (
    <WhatIfPromptPage
      title="Operations What If"
      blurb="Ask in plain English, or pick a prompt. Hypothetical fill, backorders, writers, invoice-to-ship, and warehouse stay on these pages — the live operations numbers do not change."
      examples={OPERATIONS_EXAMPLES}
      sections={OPERATIONS_SECTIONS}
      destForQuestion={destForOperationsQuestion}
      parseHint="Say what should change. For example: fill rate to 75%, or reduce backorders by 25%."
    />
  );
}
