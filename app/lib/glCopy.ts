/** Client-safe GL copy. Do not import glScope / tenant-scope from client modules. */

export const GL_ALIGN_BANNER = "GLs do not align please use single tenant";
export const GL_INSUFFICIENT_DATA = "insufficient data";
/** GL Overview KPI: product + other sales. Distinct from P&L "Net sales". */
export const GL_OVERVIEW_PRODUCT_SALES_YTD_LABEL = "Product sales YTD";
/** P&L / income-statement subtotal. Includes other income; do not rename. */
export const PL_NET_SALES_LABEL = "Net sales";
/** P&L recon when the Income Summary account is absent — never a fake $0.00 / 0.0%. */
export const PL_INCOME_SUMMARY_UNAVAILABLE = "Income Summary unavailable, reconciliation not performed";
/** Combined budget/actuals: a membership tenant has no matching budget. */
export const GL_MISSING_BUDGET_BANNER = "Some tenants have no budget";

export function missingBudgetBanner(tags: string[] | null | undefined): string | null {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  const list = Array.isArray(tags) ? tags : [];
  for (let i = 0; i < list.length; i++) {
    const tag = String(list[i] || "").trim().toUpperCase();
    if (!tag || seen[tag]) continue;
    seen[tag] = true;
    out.push(tag);
  }
  if (!out.length) return null;
  return GL_MISSING_BUDGET_BANNER + ": " + out.join(", ");
}

/** Avoid "Budget Budget: CPG only" when the name already starts with Budget. */
export function statementBudgetChromeLabel(name?: string | null): string {
  const text = String(name || "").trim();
  if (!text) return "";
  if (/^budget\b/i.test(text)) return text;
  return "Budget " + text;
}

export function ownerScopeChip(ownerTag?: string | null): string {
  const tag = String(ownerTag || "").trim().toUpperCase();
  return tag ? tag + " only" : "Owner tenant only";
}
