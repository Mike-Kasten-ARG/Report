"use client";

import { destForPurchasingQuestion, PURCHASING_EXAMPLES, PURCHASING_SECTIONS } from "../../lib/whatIf/promptCatalog";
import { WhatIfPromptPage } from "../WhatIfPromptPage";

export default function WhatIfPurchasingPromptsPage() {
  return (
    <WhatIfPromptPage
      title="Purchasing What If"
      blurb="Ask in plain English, or pick a prompt. Hypothetical open POs, vendors, receipts, and late inbound stay on these pages — the live purchasing book does not change."
      examples={PURCHASING_EXAMPLES}
      sections={PURCHASING_SECTIONS}
      destForQuestion={destForPurchasingQuestion}
      parseHint="Say what should change. For example: reduce open purchase orders by 20%, or delay the largest supplier by 14 days."
    />
  );
}
