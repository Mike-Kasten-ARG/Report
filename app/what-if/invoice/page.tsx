"use client";

import { destForInvoiceQuestion, INVOICE_EXAMPLES, INVOICE_SECTIONS } from "../../lib/whatIf/promptCatalog";
import { WhatIfPromptPage } from "../WhatIfPromptPage";

export default function WhatIfInvoicePromptsPage() {
  return (
    <WhatIfPromptPage
      title="Invoice What If"
      blurb="Ask in plain English, or pick a prompt. These rebuild Overview, Margin, Trends, products, customers, states, and ship via."
      examples={INVOICE_EXAMPLES}
      sections={INVOICE_SECTIONS}
      destForQuestion={destForInvoiceQuestion}
      parseHint="Say what should change. For example: gross profit 5 points higher, prices 3% higher, or sales 10% higher."
    />
  );
}
