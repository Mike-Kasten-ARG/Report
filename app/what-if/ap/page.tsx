"use client";

import { AP_EXAMPLES, AP_SECTIONS, destForApQuestion } from "../../lib/whatIf/promptCatalog";
import { WhatIfPromptPage } from "../WhatIfPromptPage";

export default function WhatIfApPromptsPage() {
  return (
    <WhatIfPromptPage
      title="AP What If"
      blurb="Ask in plain English, or pick a prompt. Hypothetical results stay on these pages — reported actuals do not change."
      examples={AP_EXAMPLES}
      sections={AP_SECTIONS}
      destForQuestion={destForApQuestion}
      parseHint="Say what should change. For example: pay 25% of outstanding AP, or capture 50% of available discounts."
    />
  );
}
