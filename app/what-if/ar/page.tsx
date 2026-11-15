"use client";

import { AR_EXAMPLES, AR_SECTIONS, destForArQuestion } from "../../lib/whatIf/promptCatalog";
import { WhatIfPromptPage } from "../WhatIfPromptPage";

export default function WhatIfArPromptsPage() {
  return (
    <WhatIfPromptPage
      title="AR What If"
      blurb="Ask in plain English, or pick a prompt. Hypothetical results stay on these pages — reported actuals do not change."
      examples={AR_EXAMPLES}
      sections={AR_SECTIONS}
      destForQuestion={destForArQuestion}
      parseHint="Say what should change. For example: collect 10% of outstanding receivables, or on-time payment rate to 50%."
    />
  );
}
