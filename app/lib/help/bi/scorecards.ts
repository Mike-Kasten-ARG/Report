import type { HelpArticle } from "../types";

export const SCORECARDS_ARTICLE: HelpArticle = {
  slug: "scorecards",
  title: "Executive Scorecards",
  summary:
    "Grade customers, vendors, the sales book, and salespeople with a five-metric mix you can tune. Sliders set the weights. Dig in explains the score. 360s add the full picture.",
  sections: [
    {
      id: "what-it-is",
      heading: "What scorecards are",
      blocks: [
        {
          type: "p",
          text: "Executive Scorecards sit in the Ask Mike BI sidebar. Landing page is Customer Scorecard. Each card uses a five-metric mix that always adds to 100%. You tune that mix on Executive Scorecard Sliders (or Edit slider mix on the card). You cannot invent a grade — the mix is applied to the tenant dashes you already have.",
        },
        {
          type: "ul",
          items: [
            "Customer Scorecard — peer rank 0–100 versus other customers in this filter.",
            "Vendor Scorecard — peer rank versus other vendors.",
            "Sales Scorecard — CEO letter grade of the filtered book versus last year. No entity picker.",
            "Salesperson Scorecard — peer rank of one rep versus other salespeople. Not the same as Sales Scorecard.",
            "Sliders — Customer, Vendor, Sales, and Salesperson Scorecard Slider pages under Executive Scorecard Sliders.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Two different sales grades",
          text: "Sales Scorecard grades the book versus last year (letter in the ring). Salesperson Scorecard ranks one person against peers. Salesman 360 uses the Sales Scorecard letter for that rep’s filter — not the salesperson peer rank.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use scorecards",
      blocks: [
        {
          type: "ul",
          items: [
            "You want a single 0–100 (or letter) before you open a 360 or a dash table.",
            "You need to compare one customer, vendor, or salesperson to peers in the same filter.",
            "You want to change what “good” means — raise GP% weight, lock Sales, then re-read the ring.",
            "Open Mike's 360 when you need AR, POs, shorts, or a next-step narrative. Open the dash when you need the full export.",
          ],
        },
      ],
    },
    {
      id: "metrics",
      heading: "What each card grades",
      blocks: [
        {
          type: "p",
          text: "Customer: Sales volume, Gross profit %, Year-over-year growth, On-time payment, Quote conversion. Each statistic is a peer percentile, then weighted.",
        },
        {
          type: "p",
          text: "Vendor: Sales volume, Gross profit %, Year-over-year growth, Fill rate, Return health — peer percentiles versus other vendors.",
        },
        {
          type: "p",
          text: "Sales (book vs last year): Sales dollars, Gross profit dollars, Gross profit %, Active customers, Average invoice. 50 is even with last year. 100 is about +20% or better (GP% uses ±2 points for the full swing). Letters: A Well ahead of last year through F Well behind last year.",
        },
        {
          type: "p",
          text: "Salesperson: Sales dollars, Gross profit dollars, Year-over-year growth, Invoice activity, Gross profit % — peer percentiles versus other salespeople in the same year / month / branch window.",
        },
      ],
    },
    {
      id: "how-to-use",
      heading: "How to read and tune",
      blocks: [
        {
          type: "ol",
          items: [
            "Set sidebar Year, Month, Salesman, and Branch. The filter line under the title shows the window (for example Last 3 years · All salesmen · All branches). Sales defaults to This year when year is blank.",
            "Pick a customer, vendor, or salesperson when the chooser is on the page. Empty filter says No customers / vendors / salespeople in this filter.",
            "Read the ring (0–100 or letter), Rank n of peers on peer cards, and the Slider mix bars. Top bar is your weights; bottom bar is how they became this entity’s points.",
            "Each metric card shows Raw (or This year / Last year on Sales), Slider weight, Effective weight, and Points.",
            "Toggle Last month or Last 6 months for the sparkline. Empty trend: No previous 6 months of scores yet.",
            "Click Dig in for Why this score, Hurting / Helping the score, Movers, and Deep links. That drawer is not Ask Mike.",
            "Click Edit slider mix to open the matching slider page. Lock a weight so the others rebalance. Reset to 20% each restores the default. Weights stay in this browser.",
            "Export CSV downloads the current filter and weights.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Effective weight",
          text: "If a metric has no data in this filter, its slider weight is redistributed. The card says so. Effective weight is what actually scored — not always the slider you set.",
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
            "Save a company-wide slider mix for every user. Weights are per browser.",
            "Grade a product or product line — those 360s use a mix-versus-last-year letter, not a scorecard.",
            "Treat Dig in as Ask Mike. Follow-up chips live on Mike's 360 and Morning Brief.",
            "Change invoices, AR, quotes, or fill from the scorecard.",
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
              title: "Customer score",
              prompt: "What is this customer's scorecard score and rank, and what is dragging the mix?",
              why: "Uses the customer on the page. Open Customer 360 for the same score plus AR and orders.",
            },
            {
              title: "Sales book",
              prompt: "What is the Sales Scorecard grade versus last year and why?",
              why: "CEO letter for the filtered book — same ring as Sales Scorecard.",
            },
            {
              title: "Salesperson peers",
              prompt: "How does this salesperson rank versus other salespeople in this window?",
              why: "Salesperson Scorecard, not the Sales letter grade.",
            },
            {
              title: "Vendor fill",
              prompt: "How healthy is this vendor on fill rate and returns versus peers?",
              why: "Vendor Scorecard fill and Return health metrics.",
            },
          ],
        },
      ],
    },
    {
      id: "tips",
      heading: "Tips that save time",
      blocks: [
        {
          type: "ul",
          items: [
            "Set filters before you compare ranks. Rank n of peers is only meaningful inside the current window.",
            "Use Dig in deep links: Customer → invoices, AR, returns; Vendor → purchasing and late inbound; Salesperson → Salesman 360 and Margin Report.",
            "Morning Brief’s Sales chip is this same Sales Scorecard letter.",
            "If every metric says its weight was redistributed, the filter has no scorecard facts — widen year or clear salesman.",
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
            "Scorecards missing. — Executive Scorecards is its own grant. Sliders are a separate grant.",
            "Chooser empty. — No customers / vendors / salespeople in this filter. Clear product line or widen year.",
            "Letter looks wrong after you moved sliders. — Confirm you are on the Sales Scorecard (YoY) versus Salesperson (peers), then check Effective weight.",
            "Trend empty. — Need prior months of scores for Last 6 months.",
            "Dig in says No lagging/leading weighted metrics. — The mix has nothing to explain in this payload; open the named dash instead.",
          ],
        },
      ],
    },
  ],
};
