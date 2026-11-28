"use client";

import { destForInventoryQuestion, INVENTORY_EXAMPLES, INVENTORY_SECTIONS } from "../../lib/whatIf/promptCatalog";
import { WhatIfPromptPage } from "../WhatIfPromptPage";

export default function WhatIfInventoryPromptsPage() {
  return (
    <WhatIfPromptPage
      title="Inventory What If"
      blurb="Ask in plain English, or pick a prompt. Hypothetical stock stays on these pages — the live snapshot does not change."
      examples={INVENTORY_EXAMPLES}
      sections={INVENTORY_SECTIONS}
      destForQuestion={destForInventoryQuestion}
      parseHint="Say what should change. For example: replenish the top 20 shortages, or reduce inventory value by 10%."
    />
  );
}
