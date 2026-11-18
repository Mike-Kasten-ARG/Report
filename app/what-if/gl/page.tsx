"use client";

import { destForGlQuestion, GL_EXAMPLES, GL_SECTIONS } from "../../lib/whatIf/promptCatalog";
import { WhatIfPromptPage } from "../WhatIfPromptPage";

export default function WhatIfGlPromptsPage() {
  return (
    <WhatIfPromptPage
      title="GL What If"
      blurb="Ask in plain English, or pick a prompt. Hypothetical results stay on these pages — reported actuals do not change."
      examples={GL_EXAMPLES}
      sections={GL_SECTIONS}
      destForQuestion={destForGlQuestion}
      parseHint="Say what should change. For example: gross margin improved by 2 percentage points, or customers paid invoices 15 days faster."
    />
  );
}
