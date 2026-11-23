import type { HelpArticle } from "../types";

export const GL_DASH_ARTICLE: HelpArticle = {
  slug: "gl-dash",
  title: "GL Dash",
  summary:
    "Formatted P&L and balance sheet, financial report period close, account-to-line mapping, cash flow, budgets, raw monthly rows, and wholesale financial ratios. Year, month, and branch apply on statements. This is not a salesman book.",
  sections: [
    {
      id: "what-it-is",
      heading: "What GL Dash is",
      blocks: [
        {
          type: "p",
          text: "GL Dash is the financial book in Ask Mike BI. Open it from GL Dash. Landing page is GL Overview. Sidebar year and month apply. P&L and Balance Sheet are formatted statements with current month, YTD, prior year, budget, and dollar / percent variance versus both prior year and budget. All branches is the consolidated company statement. One branch recuts the same layout when the ledger is posted by branch. Statement Builder saves customer-specific row layouts. Mapping saves account-to-line maps on the same customer. Salesman-restricted tenants are locked out of GL (a mixed user still sees unrestricted tenants only).",
        },
        {
          type: "ul",
          items: [
            "Overview — as of the latest period with actuals, never a future or budget-only month. Period-end balance, Product sales YTD, Gross Margin %, Quick Ratio, plus time, GROUP, and PY vs AC charts. Every month after as-of — including the current calendar month when books lag — is labeled Budget / Future and stays out of actual KPIs, YTD, and variance.",
            "P&L / Balance Sheet — expandable statement lines (Actual, Actual YTD, prior year, Budget, vs prior year, Var $ / Var % versus budget), selected accounting period, Consolidated or Branch chip from Filters, reconciliation badge. Users see RECONCILED when net income ties to Income Summary within $1, and when assets equal liabilities + equity + current-year net income within $1. Masters also see the numeric difference when Income Summary is present. When the Income Summary account is absent, the P&L shows one status — Income Summary unavailable, reconciliation not performed — and never a $0.00 / 0.0% difference. Click vs Prior year or Var $ to drill that line to accounts and monthly activity, Excel/PDF export, and Download PDF package or Download Excel package (P&L + Balance Sheet + Cash Flow + Actual vs Budget for the selected period and layout). Missing budget stays blank (—), not a silent $0. Annual budget amounts are spread evenly across fiscal periods P01–P12. P&L has With budgets / Without budgets buttons that include stored GL budgets on the statement: With budgets shows Budget / Var $ / Var % (YTD vs YTD plan, including on the trailing layout). Without budgets hides those columns and the missing-budget notices. The default P&L is With budgets on Actual / YTD / Prior year. P&L also has a Month / YTD / Prior YTD / Last 12 months column layout (Last 12 months is rolling fiscal periods through the selected period, including across the FY boundary). That trailing view starts Without budgets until you click With budgets. The chosen columns flow to Excel and PDF, and each drill uses that column's date range. Balance-sheet Last 12 months is the as-of ending balance, not a 12-period sum; the balance sheet stays on the standard columns so that figure is not shown.",
            "Statement Builder — save and load customer-specific layouts for P&L, Balance Sheet, and Cash Flow. Reorder sections, move lines, show or hide rows. Hidden lines still count in totals. The same layout is used for consolidated and branch.",
            "Financial Reports — pick a calendar month and the matching fiscal period, then load statement numbers for that close. Other report pages and PDF use the same period. All branches is consolidated; one branch follows the Filters chip.",
            "Mapping — unmapped, misclassified, and Income Summary reconciling accounts listed first. GL account to statement line, saved per customer on the active layout.",
            "Cash Flow — Cash Flow Statement, indirect method, with month, quarter, YTD, and prior-year comparisons through the as-of date. Badge: RECONCILED when Beginning cash + period activity (operations + investing + financing) equals Ending cash within the 0.1% Inform tolerance; otherwise REVIEW REQUIRED. Click any cash-flow line for the GL accounts that contribute and their monthly activity (empty span shows a clear empty state, not $0). Non-cash items (depreciation / amortization) are labeled and added back. Prepaid expenses (B PPD EXP) and accruals are their own operating lines — not dumped into Other, Reconciling items, or IS. GL accounts with activity that are not on the O/I/F map are listed on the page (not silent heuristics-only). Unexplained residual is shown only when something still does not classify, with the leftover groups named. Same Download PDF package and Download Excel package controls as P&L and Balance Sheet; those packages print the same Mo/Q/YTD/PY cash-flow columns. Missing windows stay blank — they are not invented.",
            "Budgets — tenant-stored budget headers and lines. Create a budget (Name, Fiscal year, Original/Revised/Forecast, company/branch/dept/account scope), Import Excel/CSV, map each line to a GL account, compare to GL actuals or another version. Scope is a header label; nte_glb actuals stay company-level. Annual amounts allocate across the 12 fiscal periods before they hit the P&L. Not an ERP post.",
            "Raw Data — monthly GL rows with Report / GROUP / Item and export.",
            "Financial Ratios — wholesale distribution metrics from GL group balances, featured cards, 24-month trend, cash conversion days, and Why it matters for distribution.",
            "What If — under What If → GL: profitability (gross margin points, opex, top 5 opex, payroll, COGS, revenue at current GM, operating profit $), working capital (faster collections, AR $, inventory %, supplier terms), balance sheet (pay down debt, buy equipment), and planning (sales next quarter, GM points lower). Those rebuild Overview, P&L, Balance Sheet, Cash Flow, and Financial Ratios. Prior year and budget stay as booked. Hypothetical results stay on the What If pages — they do not rewrite reported actuals.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Product sales YTD versus Net sales",
          text: "Product sales YTD is product plus other sales on the GL Overview. Net sales on the P&L is the statement definition that includes other income, so the two differ by design.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Two different GMROIs",
          text: "GL Financial Ratios can show a company-level GMROI from the ledger. Inventory Dash GMROI / Turns is SKU and stock based. Do not mix the two in one sentence to Mike.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use GL Dash",
      blocks: [
        {
          type: "ul",
          items: [
            "You need product sales YTD, P&L net sales, cash flow, a ratio, or budget versus actual — not invoice merchandise mix.",
            "You want to see whether Beginning cash + period activity equals Ending cash (RECONCILED).",
            "Ask Mike for a ratio or cash-flow read; open Raw Data to export the monthly rows.",
          ],
        },
      ],
    },
    {
      id: "how-to-use",
      heading: "How to use it",
      blocks: [
        {
          type: "ol",
          items: [
            "Set Year and Month. All branches is consolidated; pick one Branch in Filters for a branch statement. On Financial Reports, calendar month and fiscal period stay tied to the same GL close. Then pick Report and GROUP on Overview / Raw Data.",
            "On Statement Builder, arrange P&L, Balance Sheet, or Cash Flow rows for this customer, then Save. Hidden lines still count in totals.",
            "On Cash Flow, read month / quarter / YTD / prior year, Brought in versus Used (green in, red out), the RECONCILED badge, the beginning-to-ending cash rollforward, the Non-cash add-back chip, any Unmapped GL accounts table, and any Unexplained residual note. Click a line to open contributing accounts and monthly activity.",
            "Download PDF package or Download Excel package from P&L, Balance Sheet, or Cash Flow to get a customer-delivery package of all three statements plus Actual vs Budget for the sidebar year/month, this customer's saved layouts, and stored budget versions. Cash Flow in the package uses Mo/Q/YTD/PY. Missing budgets and missing cash-flow windows stay blank — they are not invented.",
            "On Budgets, set company / branch / dept / account scope and Original / Revised / Forecast, create or import Excel/CSV, map unknown lines to GL accounts, then open a budget to compare to actuals or another version.",
            "On Financial Ratios, use the detail table’s Why it matters column before you escalate a ratio that looks “off.”",
          ],
        },
      ],
    },
    {
      id: "what-you-cannot",
      heading: "What you cannot do here",
      blocks: [
        {
          type: "ul",
          items: [
            "Post a journal entry or change the ERP GL.",
            "Filter GL by salesman the way Invoice Dash does.",
            "Pick a branch on a second statement picker. Branch is the same Filters chip as Invoice and Morning Brief.",
            "Treat an imported budget as a posted ledger.",
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "Questions that work",
      blocks: [
        {
          type: "examples",
          items: [
            {
              title: "Product sales YTD and margin",
              prompt: "What is product sales YTD and gross margin percent on the GL?",
              why: "GL Overview KPIs.",
            },
            {
              title: "Cash flow",
              prompt: "Does this year's cash flow statement reconcile beginning cash plus activity to ending cash, and what drove operations?",
              why: "Cash Flow Statement RECONCILED badge and rollforward.",
            },
            {
              title: "Ratios",
              prompt: "What are the key financial ratios for wholesale distribution as of this GL date?",
              why: "Financial Ratios page.",
            },
          ],
        },
      ],
    },
    {
      id: "troubleshooting",
      heading: "Troubleshooting",
      blocks: [
        {
          type: "ul",
          items: [
            "Statement still says Consolidated after you picked a branch. — These books are posted company-wide. Clear filters or keep the Branch chip; the layout is the same either way.",
            "No groups for this filter. — Widen GROUP or change Report.",
            "REVIEW REQUIRED on Cash Flow. — Beginning + classified period activity does not equal ending cash within 0.1%. Read Unmapped GL accounts and Unexplained residual for named leftover accounts before you escalate. Open Raw Data and the as-of date.",
            "PDF or Excel package was not created. — The selected period is missing P&L activity, Balance Sheet balances, or a cash-flow statement. The app will not download an empty package.",
            "Budget comparison is blank. — No stored GL budget (or no lines) for that fiscal year. Create or import a budget on Budgets. The package will not invent plan numbers.",
            "Budget import fails. — Map a GL account (or group) column, or map each source line onto the catalog. Bad headers, unknown accounts, and duplicates are called out; valid rows can still import. This is not an ERP import.",
            "P&L Budget / Var $ / Var % are blank. — No stored budget for this fiscal year, or the annual amount could not be allocated to periods. That is intentional: missing plan is not shown as $0. If the columns are missing entirely, click With budgets — trailing Month / YTD / Prior YTD / Last 12 months starts without them.",
            "Tab missing. — GL Dash is a User Master grant.",
          ],
        },
      ],
    },
  ],
};
