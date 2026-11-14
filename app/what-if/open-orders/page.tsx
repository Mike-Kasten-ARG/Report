"use client";

import {
  destForOpenOrderQuestion,
  OPEN_ORDER_EXAMPLES,
  OPEN_ORDER_SECTIONS,
} from "../../lib/whatIf/promptCatalog";
import { WhatIfPromptPage } from "../WhatIfPromptPage";

export default function WhatIfOpenOrderPromptsPage() {
  return (
    <WhatIfPromptPage
      title="Open Orders What If"
      blurb="Ask in plain English, or pick a prompt. These rebuild the live order book, Backorders, Quotes, and Customer Breakdown."
      examples={OPEN_ORDER_EXAMPLES}
      sections={OPEN_ORDER_SECTIONS}
      destForQuestion={destForOpenOrderQuestion}
      parseHint="Say what should change. For example: clear orders older than 90 days, or convert 20% of open quotes."
    />
  );
}
