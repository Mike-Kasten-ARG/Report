"use client";

import {
  destForReturnsQuestion,
  RETURNS_EXAMPLES,
  RETURNS_SECTIONS,
} from "../../lib/whatIf/promptCatalog";
import { WhatIfPromptPage } from "../WhatIfPromptPage";

export default function WhatIfReturnsPromptsPage() {
  return (
    <WhatIfPromptPage
      title="Returns What If"
      blurb="Ask in plain English, or pick a prompt. These rebuild Returns Overview, Lines, Customers, and Products."
      examples={RETURNS_EXAMPLES}
      sections={RETURNS_SECTIONS}
      destForQuestion={destForReturnsQuestion}
      parseHint="Say what should change. For example: reduce total returns by 20%, or Acme reduced returns to the company average."
    />
  );
}
