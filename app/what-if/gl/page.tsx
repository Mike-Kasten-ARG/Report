"use client";

import { destForGlQuestion, GL_EXAMPLES, GL_SECTIONS } from "../../lib/whatIf/promptCatalog";
import { WhatIfPromptPage } from "../WhatIfPromptPage";

export default function WhatIfGlPromptsPage() {
  return (
    <WhatIfPromptPage
      title="GL What If"
      blurb="Ask in plain English, or pick a prompt. These rebuild GL Overview, P&L, Cash Flow, and Financial Ratios."
      examples={GL_EXAMPLES}
      sections={GL_SECTIONS}
      destForQuestion={destForGlQuestion}
      parseHint="Say what should change. For example: product sales were 10% higher, or operating expenses dropped 10%."
    />
  );
}
