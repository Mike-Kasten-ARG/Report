import type { HelpArticle } from "./types";

/** Collections Help slugs under /settings/help/collections/<slug>. */
export const COLLECTIONS_HELP_SLUGS = [
  "landing",
  "aging",
  "letters",
  "letter-types",
  "letterhead",
  "task-list",
  "collectors",
  "notes-promises",
  "over-promise",
  "ask-mike",
] as const;

export type CollectionsHelpSlug = (typeof COLLECTIONS_HELP_SLUGS)[number];

export const COLLECTIONS_LANDING_ARTICLE: HelpArticle = {
  slug: "landing",
  title: "Collections landing",
  summary:
    "Home for Ask Mike Collections. The command center at /collections shows past-due dollars, open promises, letters, overdue follow-ups, and launch cards — then you pick a desk.",
  featured: true,
  sections: [
    {
      id: "what-it-is",
      heading: "What the landing is",
      blocks: [
        {
          type: "p",
          text: "Ask Mike Collections is a separate product in the logo menu — not a row in the Ask Mike BI sidebar, and not the AR/AP Dash. Day-to-day chase work lives here: aging, letters, promises, and follow-ups.",
        },
        {
          type: "p",
          text: "Home at /collections is the command center. It is not the Aging Dashboard. Aging is the next nav row, Homepage (Aging), at /collections/homepage. Opening Ask Mike Collections from the logo menu lands you on Home.",
        },
        {
          type: "ul",
          items: [
            "Five KPI cards — Past due $, Open PTP, Letters sent, Tasks due, Over-promise. Each card opens the matching desk.",
            "Next-action chips — Work aging, Open task list, Collectors, Review over-promise, Letters, Notes, and Ask Mike Collections.",
            "A large Ask Mike Collections bar — opens the drawer on this tenant’s collections numbers.",
            "Launch cards for Aging, Task list, Collectors, Exceeding promise, Letters, Letter types, Document settings, Notes, and Ask Mike.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Your tenant, your chase book",
          text: "Collections only sees the company you are signed into. Switching tenants changes whose open AR, promises, and letter history Mike and the desks read. They never mix companies.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to start on Home",
      blocks: [
        {
          type: "p",
          text: "Open Home when you want the morning picture before you pick a queue. Open a desk when you already know the job.",
        },
        {
          type: "ul",
          items: [
            "You want past-due dollars, open promise-to-pay, letters sent, overdue follow-ups, and invoices exceeding promise in one strip.",
            "You are new to Collections and need a map of the desks.",
            "You want to ask Mike who is past due or what to chase today without hunting a screen first.",
          ],
        },
        {
          type: "p",
          text: "Skip Home and go straight to Aging when you need the five days-past-due cards. Go to Task List for the calendar. Go to Letters to assign, print, or email. Go to Exceeding promise when open AR is bigger than the promise.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to open Collections",
      blocks: [
        {
          type: "ol",
          items: [
            "In the logo menu (top of the left rail), choose Ask Mike Collections. You land on /collections.",
            "Or open Workspace → Help → Ask Mike Collections, then use Open Ask Mike Collections in the left column.",
            "On a phone, open the Collections menu (☰), then Home.",
            "From any Collections page, click Home in the left rail to return to the command center.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "If you do not see Collections",
          text: "This tenant needs the Collections product, and you need a session that can open it. Workspace Help is available to every signed-in tenant user; the Collections desks are not. Ask a master user to grant Collections, pick the right tenant, then sign out and back in.",
        },
      ],
    },
    {
      id: "where-to-go",
      heading: "Where each desk lives",
      blocks: [
        {
          type: "ul",
          items: [
            "Home — /collections — command center KPIs and launch cards.",
            "Homepage (Aging) — /collections/homepage — open AR by Current, 1-30, 30-60, 60-90, 90-120, 120+.",
            "Task List — /collections/task-list — chase queue and calendar. Add ?view=calendar for the calendar. Add ?owner= to open one collector’s queue.",
            "Collectors — /collections/collectors — assign owners, balance by collector, overdue follow-ups, broken promises, activity, and recovery.",
            "Exceeding promise — /collections/over-promise — customers whose open AR is greater than promised $.",
            "Letters — /collections/letters — assign a letter type, print the PDF pack, or blast email.",
            "Letter types — /collections/letter-types — template wording the print pack reads.",
            "Document settings — /collections/letterhead — company sender name and letterhead logo.",
            "Notes — /collections/notes — call logs and promise notes.",
          ],
        },
        {
          type: "p",
          text: "The same list is in the Collections sidebar. Home KPI cards and launch tiles jump to those routes. Aging bucket cards jump to Letters with ?bucket=current (or 1-30, 30-60, 60-90, 90-120, 120+).",
        },
      ],
    },
    {
      id: "what-it-is-not",
      heading: "What Collections is not",
      blocks: [
        {
          type: "ul",
          items: [
            "Not the Ask Mike BI AR/AP Dash. That dash is books and aging for BI. Chase work — letters, PTP, the calendar — is here.",
            "Not CRM. Pipeline, quotes, and account edits stay in Ask Mike CRM. Customer 360 still opens from a customer name when you need the health read.",
            "Not a place to post payments, change invoices, or edit inventory.",
            "Not a Predict product. Collections Ask Mike stays on Ask — booked aging, letters, promises, and follow-ups.",
          ],
        },
      ],
    },
    {
      id: "when-to-escalate",
      heading: "When to escalate",
      blocks: [
        {
          type: "ul",
          items: [
            "Stay on Home — you need the morning strip or a launch card.",
            "Open the named desk — you need the full aging cards, the worklist, a print pack, or a note.",
            "Ask Mike — you want who is past due, who broke PTP, letter status, or what to chase today.",
            "Ask a master user — Collections is missing from the logo menu, or a desk you need is blocked.",
            "Ask your company admin — every Collections page fails the same way for every user on the tenant.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "What not to escalate",
          text: "An empty aging card or a polite “I don’t have that” from Mike is the product working. Re-asking, or paging an admin for a how-to, will not create open AR.",
        },
      ],
    },
    {
      id: "examples",
      heading: "Questions that work from Home",
      blocks: [
        {
          type: "p",
          text: "These match the Ask Mike desk chips on Collections pages. Click Ask this to open the drawer (you still need Ask Mike access).",
        },
        {
          type: "examples",
          items: [
            {
              title: "Who is past due",
              prompt: "Who is past due, and which aging buckets hold the most open AR?",
              why: "Aging Dashboard — dollars and customers by days past due.",
            },
            {
              title: "Who broke PTP",
              prompt: "Who broke promise-to-pay, and what is open versus broken PTP?",
              why: "Promise-to-pay — open versus broken, then the notes desk.",
            },
            {
              title: "Chase today",
              prompt: "What should we chase today on the collections calendar and overdue follow-up queue?",
              why: "Task List calendar — overdue, due today, and upcoming.",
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
            "Home KPIs are the same manager-strip numbers Aging and Task List show above those pages.",
            "A dash (—) on a KPI means that store is not available yet, not that the balance is zero.",
            "If Home says Collections is not on this tenant, switch tenants or ask for the product flag. Master access alone does not invent a grant on a locked tenant.",
            "Use the Ask Mike bar on Home when the question is already a metric. Open the desk when you need to click rows.",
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
            "“Collections is not on this tenant.” — Pick a tenant that has Collections, or ask a master user to turn the product on.",
            "Logo menu has no Ask Mike Collections. — Same grant. Help still opens; the desks do not.",
            "Home KPIs are dashes. — Open the named desk. Aging may still load even when a promise or letter cell is empty.",
            "You expected Aging and got Home. — /collections is the command center. Aging is /collections/homepage, labeled Homepage (Aging).",
          ],
        },
      ],
    },
  ],
};

export const COLLECTIONS_AGING_ARTICLE: HelpArticle = {
  slug: "aging",
  title: "Aging Dashboard",
  summary:
    "Open AR by days past due. Six cards — Current, 1-30, 30-60, 60-90, 90-120, 120+ — plus customer and open-AR totals. Click a card to open Letters in that bucket.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Aging is",
      blocks: [
        {
          type: "p",
          text: "Homepage (Aging) at /collections/homepage is the chase aging book. It is days past due on open invoices (balance greater than zero) for the signed-in tenant — not the Ask Mike BI AR/AP Dash, and not the Home command center.",
        },
        {
          type: "ul",
          items: [
            "Totals — how many customers, and how much open AR, across every bucket.",
            "Six cards — Current, 1-30, 30-60, 60-90, 90-120, 120+. Each shows dollars and customer count.",
            "As-of date — when the extract behind the cards landed, when the API sends one.",
            "Manager strip — $ by bucket, Open PTP $, Letters sent, Overdue follow-ups, Exceeding promise. Same strip as Task List.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Half-open buckets",
          text: "Current is not yet due (including due today) and invoices with no due date. 1-30 is 1 up to (but not including) 30 days past due. 30-60 is 30 up to 60, and so on. 120+ is 120 days and older.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Aging",
      blocks: [
        {
          type: "ul",
          items: [
            "You want the past-due picture before you write letters.",
            "You know the band (60-90, 120+) and want to drill into Letters with that filter.",
            "Home’s Past due $ card looked off and you want the five-card split.",
          ],
        },
        {
          type: "p",
          text: "Stay on Home when you only need the one past-due number. Open Task List when the job is a follow-up date, not a letter. Open Exceeding promise when the issue is open AR versus PTP, not days past due.",
        },
      ],
    },
    {
      id: "how-to-use",
      heading: "How to work the dashboard",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Homepage (Aging) from the Collections rail, or click Past due $ / the Aging tile on Home.",
            "Read the two totals, then the six cards. Older bands are usually the hotter chase.",
            "Click a card. Letters opens with ?bucket=current (or 1-30, 30-60, 60-90, 90-120, 120+).",
            "Use the manager strip to jump to Letters, the Task List calendar, or Exceeding promise without leaving the picture.",
          ],
        },
        {
          type: "p",
          text: "Aging does not assign letters, print PDFs, or write promises. Those stay on Letters, Letter types, Document settings, Notes, and Task List.",
        },
      ],
    },
    {
      id: "vs-task-list",
      heading: "Aging buckets versus Task List buckets",
      blocks: [
        {
          type: "p",
          text: "Homepage and Letters share one bucket set: Current, 1-30, 30-60, 60-90, 90-120, 120+. Task List filters use a different set — Current, 1-30, 31-60, 61-90, 91-150, 150+ — because that queue is built from the AR aging row, not the letter worklist.",
        },
        {
          type: "callout",
          tone: "tip",
          title: "Pick the desk that matches the job",
          text: "Writing a letter? Use Homepage → Letters with Current … 120+. Scheduling a call? Use Task List filters. Do not expect the same overdue band labels on both screens.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Aging cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Post a payment or change an invoice.",
            "Show another tenant’s AR.",
            "Replace the BI AR/AP Dash (cash in versus cash out, paid history).",
            "Print or email a letter. Click the card, then use Letters.",
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "Ask Mike from Aging",
      blocks: [
        {
          type: "examples",
          items: [
            {
              title: "Past due by bucket",
              prompt: "Who is past due, and which aging buckets hold the most open AR?",
              why: "Same six cards you see on Aging, quoted in the drawer.",
            },
            {
              title: "Morning strip",
              prompt: "What are collections KPIs — aging, open PTP, letters sent, overdue follow-ups, and invoices exceeding promise?",
              why: "Manager strip — the bar above Aging and Task List.",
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
            "Empty cards mean no open AR in that band, not a broken page.",
            "The as-of line is the aging book, not a live payment feed.",
            "Manager-strip bucket dollars click through to the same Letters ?bucket= links as the cards.",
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
            "“Aging Dashboard” error / failed to load. — Confirm you are on a tenant with Collections and retry. If it repeats, open Home; the command-center Past due $ card uses the same strip.",
            "No open AR aging to show. — There are no open invoices with a balance. You can still create a follow-up on Task List with a customer # and date.",
            "Clicked a card and Letters is empty. — That bucket has customers on the card but the worklist may still be loading, or the customer search is filtering. Clear Find customer and set the bucket tab to All to compare.",
          ],
        },
      ],
    },
  ],
};

export const COLLECTIONS_LETTERS_ARTICLE: HelpArticle = {
  slug: "letters",
  title: "Collection letters",
  summary:
    "Select open invoices, assign a letter type, print one PDF pack (one letter per customer), or blast email. Same-customer invoices share one statement with an invoice table, totals, and a remit line.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Letters is",
      blocks: [
        {
          type: "p",
          text: "Letters at /collections/letters is the worklist. Customers are ranked by dollars × aging band × (1 + broken promise count). Older bands and broken promise-to-pay float to the top. Task List keeps its own high / medium / normal badges — this score is Letters only.",
        },
        {
          type: "ul",
          items: [
            "Aging tabs — All, plus Current, 1-30, 30-60, 60-90, 90-120, 120+. Homepage cards land you on a tab via ?bucket=.",
            "Find customer — name or customer #. A ?customer= link from another desk opens that account.",
            "Letter type — Reminder, Past due, Final notice, or any active type from Letter types.",
            "Assign letter type — records the type on the selected invoices (history action: assign).",
            "Print PDF — downloads one print pack. One letter per customer; every selected invoice is on the line table (additional pages if needed).",
            "Blast email — one send per customer, after an exact recipient + message + PDF preview. Live bulk email is blocked; confirm records a dry-run or mock.",
          ],
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Letters",
      blocks: [
        {
          type: "ul",
          items: [
            "You clicked an Aging card and want to write that band.",
            "You need a paper or PDF statement with letterhead, invoice lines, amount due, and a remit CTA.",
            "You want to preview the same pack as email, one message per customer, without a live send.",
            "You need to see who already got a letter (ask Mike “letter status,” or stay here and work the list).",
          ],
        },
        {
          type: "p",
          text: "Edit template wording on Letter types. Change the company logo or sender on Document settings. Log a call or PTP from the customer drawer on this page, or from Notes.",
        },
      ],
    },
    {
      id: "print-pack",
      heading: "How to print the PDF pack",
      blocks: [
        {
          type: "ol",
          items: [
            "Set the aging tab (or leave All). Search if you have a customer in mind.",
            "Expand a customer. Check the invoices that belong on the statement — or check the customer to take every open invoice in view.",
            "Pick a letter type. Active types come from Letter types; stub types appear only if the catalog is unavailable.",
            "Click Print PDF. The browser downloads a pack. Same-customer invoices share one letter.",
            "Print or file the PDF. The run is stored as a print (pdf) event in letter history.",
          ],
        },
        {
          type: "ul",
          items: [
            "The pack is a distributor statement: company letterhead band, invoice table, totals, due/promise context, remit CTA.",
            "Placeholders in the template ({invoiceId}, {customerName}, {invoiceDate}, {dueDate}, {balance}, {daysPastDue}) fill at print time from the live Letter types text.",
            "Company logo and sender come from Document settings. A customer logo, if one is set on the customer drawer, prints on the opposite side. Missing logos still print the letter.",
            "The pack prints every selected invoice. Same-customer invoices share one letter; the invoice table continues onto additional pages so the statement is complete.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Assign is not print",
          text: "Assign letter type records which template you chose. It does not create a PDF or send mail. Print PDF is the live paper path. Blast email is preview + dry-run/mock only until a future live-send PR.",
        },
      ],
    },
    {
      id: "blast-email",
      heading: "How to blast email",
      blocks: [
        {
          type: "ol",
          items: [
            "Select invoices the same way you would for print. The panel groups them into one pack per customer — invoices never cross customers.",
            "Click Blast email. Preview exact recipients, skip/block reasons, the message, and the PDF attachment before you record anything.",
            "If an address is missing, type an override for that customer. Invalid overrides are blocked. Overrides are for this send only; they are not saved to the account.",
            "Record dry-run / mock. Live bulk email cannot fire. History stores success, skip, block, fail, and bounce per customer.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Preview first — no live send",
          text: "Do not skip the preview. A missing or invalid email is cheaper to catch here than in a customer inbox. Duplicate packs are skipped. Mike can quote send history; he cannot send the blast for you.",
        },
      ],
    },
    {
      id: "customer-row",
      heading: "Customer rows and side work",
      blocks: [
        {
          type: "ul",
          items: [
            "Open a row for the invoice table, Customer 360, notes / PTP, and Create a task.",
            "Create a task schedules a follow-up date on the Task List calendar. Aging does not have to be loaded.",
            "Broken PTP on the row boosts worklist priority. An open promise can pause chase on that account.",
            "Customer 360 uses the same customer # as Mike's 360 — it does not invent a second customer page.",
          ],
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Letters cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Rewrite template copy. That is Letter types.",
            "Change company letterhead. That is Document settings.",
            "Post payments or change invoice balances.",
            "Email two customers in one message, or attach invoices from customer A onto customer B’s letter.",
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "Ask Mike from Letters",
      blocks: [
        {
          type: "examples",
          items: [
            {
              title: "Letter status",
              prompt: "What is collection letter status — how many were assigned, printed, or emailed, and for whom?",
              why: "Letter history only. Mike does not send or print.",
            },
            {
              title: "Who to write first",
              prompt: "Who is past due, and which aging buckets hold the most open AR?",
              why: "Use the dollars to pick a bucket tab, then print from this page.",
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
            "“Pick a collection letter type” / “Select at least one invoice.” — Choose a type and check at least one invoice.",
            "Unauthorized. — Sign in, pick a tenant, confirm Collections access.",
            "Letter types stubbed. — The live catalog did not load. You can still assign/print on the fallback Reminder / Past due / Final notice, then fix Letter types.",
            "No open invoices in this bucket. — Change the tab to All, or create a follow-up task with a customer # and date. Letters do not require a bucket.",
            "PDF missing the logo. — Open Document settings, save sender, upload a PNG/JPEG. Letters still print without a logo.",
            "Blast preview has no email. — Type an override for this send, or fix the customer email off this screen.",
          ],
        },
      ],
    },
  ],
};

export const COLLECTIONS_LETTER_TYPES_ARTICLE: HelpArticle = {
  slug: "letter-types",
  title: "Letter types",
  summary:
    "Master catalog for collection letter wording. Print packs and blast email read this live text — subject, greeting, body, closing — not a leftover draft.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Letter types is",
      blocks: [
        {
          type: "p",
          text: "Letter types at /collections/letter-types is the template master. Reminder, Past due, and Final notice ship as seeded types. You can edit them, deactivate them, or add new types. Letters assign/print/email pick from the active list.",
        },
        {
          type: "ul",
          items: [
            "Name — what collectors see in the Letters dropdown.",
            "Key — stable id used when assigning and printing (reminder, past-due, final-notice for the seeded three).",
            "Subject, greeting, body, closing — the words on the PDF.",
            "Active / Inactive — inactive types stay in the master but drop out of Letters.",
            "Seeded badge — the original three. You can edit the copy; seeded keys stay locked so history does not break.",
          ],
        },
      ],
    },
    {
      id: "placeholders",
      heading: "Placeholders the pack fills",
      blocks: [
        {
          type: "p",
          text: "Type these tokens in subject or body. They fill when someone prints or emails, from the invoices on that letter:",
        },
        {
          type: "ul",
          items: [
            "{invoiceId} — invoice number.",
            "{customerName} — customer name.",
            "{invoiceDate} — invoice date.",
            "{dueDate} — original due date.",
            "{balance} — amount still open.",
            "{daysPastDue} — days past due on that invoice.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Live text, not a snapshot",
          text: "The next print pack reads whatever is saved here now. Changing Past due today changes tomorrow’s PDF. It does not rewrite PDFs you already downloaded.",
        },
      ],
    },
    {
      id: "how-to-edit",
      heading: "How to add or edit a type",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Letter types. The left list is every type, including inactive.",
            "Click a row to edit, or Add type for a new one.",
            "Set name, subject, greeting, body, and closing. Leave key blank on a new type to build it from the name.",
            "Use the preview to see letterhead + this wording as a statement, not a text dump.",
            "Save. In Letters, pick the type and print to confirm.",
            "Deactivate when collectors should stop using it. Reactivate to put it back in the dropdown. Keys lock after create.",
          ],
        },
        {
          type: "p",
          text: "Document settings (sender and company logo) also appear on this page so you can preview the pack without bouncing. The dedicated letterhead desk is still /collections/letterhead.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Letter types cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Send email or download a multi-customer pack. That is Letters.",
            "Change a seeded key (reminder, past-due, final-notice).",
            "Invent invoice numbers. Placeholders stay empty until Letters prints against real invoices.",
          ],
        },
      ],
    },
    {
      id: "when-to-escalate",
      heading: "When to escalate",
      blocks: [
        {
          type: "ul",
          items: [
            "Stay here — wording, tone, or a new type.",
            "Open Document settings — logo or sender company is wrong on the preview.",
            "Open Letters — you need to assign or print, not edit copy.",
            "Ask a master user — Letter types failed to load and Letters is running on stub types.",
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
            "Keep Reminder friendly, Past due firm, Final notice last-notice. Collectors pick by name.",
            "One job per type. Do not hide a legal-hold letter inside Reminder.",
            "Mike can list type names and whether a logo is set. He will not rewrite your paragraphs.",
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
            "Letter types unavailable. — Confirm tenant + Collections access and retry. Letters may show “letter types stubbed” until this page loads.",
            "Saved but Letters still shows the old sentence. — Hard-refresh Letters and print again. Already-downloaded PDFs do not update.",
            "New type missing in Letters. — Confirm it is Active.",
          ],
        },
      ],
    },
  ],
};

export const COLLECTIONS_LETTERHEAD_ARTICLE: HelpArticle = {
  slug: "letterhead",
  title: "Document settings",
  summary:
    "Company sender name and letterhead logo for every collection letter PDF. This is who is sending the letter — not the per-customer logo on the Letters drawer.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Document settings is",
      blocks: [
        {
          type: "p",
          text: "Document settings at /collections/letterhead is the company letterhead. Sender name is required. The logo is optional. Print packs still generate if you have not uploaded a mark.",
        },
        {
          type: "ul",
          items: [
            "Company sending the letter — legal or trading name printed with the logo (for example Y&B). Max 120 characters.",
            "Upload logo — PNG or JPEG, 400 KB or smaller. Replace or remove anytime.",
            "Or paste an https image URL — saved on this tenant’s letterhead, not uploaded as a file.",
            "Print preview — letterhead band plus a sample Past due statement so you can see grayscale before you print a pack.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Company logo versus customer logo",
          text: "Company logo prints top-left on the pack. A customer logo, set on the Letters customer drawer, prints top-right. They are not the same setting. Removing the company logo does not remove customer marks.",
        },
      ],
    },
    {
      id: "how-to-set",
      heading: "How to set letterhead",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Document settings (or use the letterhead block at the top of Letter types).",
            "Type the sender company. Save sender.",
            "Upload a PNG/JPEG, or paste an https URL and Save URL.",
            "Check the preview. Grays and rules should still read in black-and-white.",
            "Open Letters, select invoices, Print PDF, and confirm the live pack.",
          ],
        },
        {
          type: "p",
          text: "Remove logo clears the company mark. Letters still print. The next pack uses whatever is saved here at print time.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Document settings cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Edit Reminder / Past due / Final notice paragraphs. That is Letter types.",
            "Set a different letterhead per letter type. One company sender, one company logo.",
            "Store a blast-email override. That override lives only on the Letters send preview.",
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "Ask Mike about letterhead",
      blocks: [
        {
          type: "examples",
          items: [
            {
              title: "Sender and logo",
              prompt: "What is the collections letterhead sender name, and is a company logo set?",
              why: "Document settings — name and whether a logo exists, not the image itself.",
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
            "Unauthorized / Master Collections access required. — Sign in, select a tenant, confirm Collections.",
            "Upload rejected. — Use PNG or JPEG at 400 KB or smaller.",
            "Preview has a logo, PDF does not. — Save sender, then print a new pack. Old downloads stay as they were.",
            "URL save fails. — The image must be a reachable https link the print job can read.",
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
            "Save sender before you upload. The form requires a company name.",
            "Prefer a simple mark. Fine hairlines disappear on a shop printer.",
            "Set letterhead once per tenant. Every collector’s pack shares it.",
          ],
        },
      ],
    },
  ],
};

export const COLLECTIONS_TASK_LIST_ARTICLE: HelpArticle = {
  slug: "task-list",
  title: "Task List",
  summary:
    "Follow-up queue for aged accounts. Set a date to place a customer on the calendar. Promise-to-pay uses that same date. If aging is empty, create a task with a customer # and date anyway.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Task List is",
      blocks: [
        {
          type: "p",
          text: "Task List at /collections/task-list is the chase queue. Rows come from open AR aging when that book is available. You add a follow-up date to put someone on the calendar. Create a task when aging has no row yet — customer # and date are enough.",
        },
        {
          type: "ul",
          items: [
            "KPIs — open tasks, high priority, overdue balance, past-due invoices, follow-ups with a date.",
            "List view — customer, balances, aging, days past due, invoices, priority, status, follow-up date.",
            "Calendar view — month or week. Overdue, due today, and upcoming. Home’s Tasks due card opens ?view=calendar.",
            "Filters — customer / salesman / branch search, aging, priority (high / medium / normal), status (open, in progress, promised, escalated).",
            "Manager strip — same bar as Aging: buckets, open PTP, letters sent, overdue follow-ups, exceeding promise.",
          ],
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Task List",
      blocks: [
        {
          type: "ul",
          items: [
            "You are calling today and need the calendar, not a letter.",
            "Home says Tasks due or Open PTP and you want the names.",
            "Aging is empty but a collector still promised a callback.",
            "A broken PTP just wrote a follow-up date and you need to see it on the calendar.",
          ],
        },
        {
          type: "p",
          text: "Print from Letters. Log the call on Notes or the Letters drawer. Review dollars-over-promise on Exceeding promise.",
        },
      ],
    },
    {
      id: "how-to-use",
      heading: "How to work the queue",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Task List. Start in List to sort with your eyes; switch to Calendar when the question is “who is due.”",
            "Filter by aging, priority, or status if the list is long. High priority is the oldest AR band (91+ / 91–150 / 150+).",
            "Set Follow-up on a row. That ISO date is the calendar date and the promise-to-pay date.",
            "Or Create a task — customer # (required), optional name, follow-up date. It lands on the calendar even when aging is empty.",
            "Click the customer name for Customer 360 when you need the health read before you call.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Calendar follow-up field",
          text: "Task List calendar reads follow-up date only. PTP promised date is a separate field on the promise. A new PTP still writes next follow-up to this same calendar field so the chip does not fork.",
        },
      ],
    },
    {
      id: "calendar",
      heading: "Calendar follow-ups",
      blocks: [
        {
          type: "ul",
          items: [
            "Overdue — follow-up date before today. Manager-strip Overdue follow-ups counts these.",
            "Due today — follow-up date is today.",
            "Upcoming — later dates. Switch month / week with the calendar control.",
            "Ask Mike “calendar follow-ups” or “chase today” to hear the same buckets without opening the grid.",
          ],
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Task List cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Post a payment or close an invoice.",
            "Print a letter. Use Letters after you pick the account.",
            "Use Homepage bucket ids (current … 120+). Task List aging filters are Current, 1-30, 31-60, 61-90, 91-150, 150+.",
            "Change a promise-to-pay. Kept, broken, and cancelled live on Notes / the promise desk.",
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "Ask Mike from Task List",
      blocks: [
        {
          type: "examples",
          items: [
            {
              title: "Chase today",
              prompt: "What should we chase today on the collections calendar and overdue follow-up queue?",
              why: "Calendar + queue. Open the names on this page.",
            },
            {
              title: "Calendar",
              prompt: "What follow-ups are overdue, due today, and coming up on the collections calendar?",
              why: "Same dates as List → Follow-up and Calendar view.",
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
            "Open AR aging is empty or unavailable. — Create a task with customer # and date. The amber note is expected, not a crash.",
            "Follow-up did not stick. — Wait for the save to finish (the date field disables while it writes). Retry once if the page errors.",
            "Calendar looks empty but List has rows. — Those rows have no follow-up date yet. Set one.",
            "Cannot find a Homepage 60-90 account. — Use search, or filter Task List aging 61-90. The labels are not the same set.",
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
            "Home → Tasks due and the strip’s Overdue follow-ups both open this calendar.",
            "Create a task from Letters when you are already on the account.",
            "Priority on this page is high / medium / normal. Letters priority is the dollars × band × broken-PTP score.",
          ],
        },
      ],
    },
  ],
};

export const COLLECTIONS_COLLECTORS_ARTICLE: HelpArticle = {
  slug: "collectors",
  title: "Collectors",
  summary:
    "Assign customers to a collector, then work that person’s queue, balance, overdue follow-ups, broken promises, activity, and recovery.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Collectors is",
      blocks: [
        {
          type: "p",
          text: "Collectors is the ownership desk. Each customer on the Task List can have one collector. The page shows every collector’s balance, overdue follow-ups, broken promises, and recovery — then opens that person’s queue.",
        },
        {
          type: "ul",
          items: [
            "Assign a customer to a collector by name.",
            "Open one collector’s queue on this page or on Task List.",
            "Balance, overdue follow-ups, and recovery are rolled up per collector.",
            "Broken promises and activity read existing promise, note, and letter history. This desk does not change a promise.",
          ],
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Collectors",
      blocks: [
        {
          type: "ul",
          items: [
            "You need to give an account an owner.",
            "You want one person’s chase book, not the whole tenant queue.",
            "You are comparing balance or recovery across collectors.",
            "You want overdue follow-ups or broken promises for one collector.",
          ],
        },
      ],
    },
    {
      id: "how-to-assign",
      heading: "How to assign a collector",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Collectors from the left rail or Home launch cards.",
            "Enter a customer #, pick a collector, and click Assign.",
            "Or open Task List and change Collector on the row.",
            "Use Unassigned to take the customer off a collector.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Names, not codes",
          text: "Collectors are the people on this tenant. The page shows their names. It does not show internal ids.",
        },
      ],
    },
    {
      id: "queues-and-recovery",
      heading: "Queues, follow-ups, and recovery",
      blocks: [
        {
          type: "ul",
          items: [
            "Queue — customers assigned to that collector, with balance and follow-up date.",
            "Overdue follow-ups — follow-up date before today on that collector’s book.",
            "Broken promises — promise history marked broken, or an open promise whose date is already past.",
            "Recovery — kept promise dollars divided by kept plus broken dollars. Cancelled promises are listed in history but do not change the rate.",
            "Activity — assignments, call logs, letters, and promise kept / broken / cancelled on those customers.",
          ],
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Collectors cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Create or change a promise-to-pay. Use Notes or the promise desk.",
            "Post a payment or close an invoice.",
            "Print a letter. Use Letters after you pick the account.",
            "Mix companies. Switching tenants changes whose collectors and queues you see.",
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "Ask Mike from Collectors",
      blocks: [
        {
          type: "examples",
          items: [
            {
              title: "Who owns the book",
              prompt: "Which collectors own the most past-due balance, and who has overdue follow-ups?",
              why: "Ownership + queue. Open the name on Collectors or Task List.",
            },
            {
              title: "Recovery",
              prompt: "What is recovery by collector, and who has broken promises?",
              why: "Same kept / broken history as the Collectors desk.",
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
            "Collector list is empty. — People on this tenant appear here. Assign anyway from Task List once usernames load.",
            "Assignment did not stick. — Wait for the save to finish, then refresh. If the page says assignment is not available yet, try again later.",
            "Broken promises look empty. — There is no broken promise history for those customers yet.",
            "Queue looks different from Task List. — Check the collector filter on both pages. Unassigned is its own queue.",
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
            "Open a collector row to see only that queue.",
            "Task List ?owner= matches the same filter as this desk.",
            "Ask Mike “who owns the past-due book” without leaving the page.",
          ],
        },
      ],
    },
  ],
};

export const COLLECTIONS_NOTES_PROMISES_ARTICLE: HelpArticle = {
  slug: "notes-promises",
  title: "Notes and promises",
  summary:
    "Call logs and promise notes, plus promise-to-pay (PTP). Disputes and exceptions (short pay, missing POD, holds) stay off the normal late-payment chase. Pending, kept, broken, or cancelled. Promised date and next follow-up are separate.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Notes and PTP are",
      blocks: [
        {
          type: "p",
          text: "Notes at /collections/notes is the tenant history for collectors. Two note types: call log and promise note. Promise-to-pay (PTP) is the dollar-and-date commitment. You add both from Notes, from the Letters customer drawer, or while you are already on an account in Task List.",
        },
        {
          type: "ul",
          items: [
            "Call log — what was said. Timestamp and signed-in user are stored with the row.",
            "Promise note — narrative next to a PTP (optional link to an existing promise).",
            "PTP — promised amount, promised date, next follow-up date, optional invoice tags. Status: pending (open), kept, broken, cancelled. Partial payments update remaining.",
            "Pause chase — while any PTP is still open (not kept, cancelled, or broken), chase can pause on that customer.",
            "Dispute or exception — invoice dispute, short pay, unapplied cash, missing POD, pricing, tax, or account hold. Open and in-review rows are not treated as a normal late payment.",
          ],
        },
      ],
    },
    {
      id: "disputes",
      heading: "How disputes and exceptions work",
      blocks: [
        {
          type: "p",
          text: "Mark a dispute or exception from the same customer drawer as notes and PTP. Pick the type, add a reason, optional notes and invoice, then save. Status is Open, In review, Resolved, or Cancelled. Resolve or cancel when the item is no longer blocking chase.",
        },
        {
          type: "ul",
          items: [
            "Invoice-level — tag the invoice so only that balance is excluded or flagged.",
            "Account-level — leave the invoice blank (typical for an account hold).",
            "History — status changes write an exception note on this customer. Filter history to Exception note.",
            "Aging and chase — open and in-review exceptions tell those desks to exclude or flag the invoice, not treat it as ordinary past-due.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Not a late payment",
          text: "A missing proof of delivery or a pricing dispute is not the same as a customer who just has not paid. Mark it so the worklist can skip or flag it.",
        },
      ],
    },
    {
      id: "ptp-status",
      heading: "How promise-to-pay status works",
      blocks: [
        {
          type: "ul",
          items: [
            "Pending / open — still expected, and the promised date is today or later. Open PTP $ on Home / the manager strip counts remaining $.",
            "Kept — they paid in full (or you marked it kept). Partial payments reduce remaining; remaining $0 marks kept. Kept rows do not count toward exceeding promise.",
            "Cancelled — you voided the promise. Also out of the exceeding-promise math.",
            "Broken — marked broken, or still pending with a promised date before today. Broken PTP boosts Letters worklist priority and can write a calendar follow-up the first time it breaks.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Two dates",
          text: "Promised date is when they said they will pay. Next follow-up is the Task List calendar date. Do not collapse them. Changing the follow-up moves the calendar chip; the promised date does not replace it.",
        },
      ],
    },
    {
      id: "how-to-add",
      heading: "How to add a note or promise",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Notes. Enter customer # (required) and optional name, then Open notes — or click a row already on the page.",
            "Filter All / Call log / Promise note if you are scanning history.",
            "In the customer drawer: pick Call log or Promise note, type the body, optionally tag invoices, save.",
            "To add PTP: promised amount, promised date, next follow-up date, optional invoices. Save. The follow-up appears on Task List.",
            "From Letters, open the customer row and use the same promise / notes panel. You do not need a second store.",
          ],
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use Notes versus other desks",
      blocks: [
        {
          type: "ul",
          items: [
            "Notes — you are logging the call or reviewing history across customers.",
            "Letters drawer — you are already assigning a letter and the customer promised on that call.",
            "Task List — you only need the date on the calendar.",
            "Exceeding promise — open AR is bigger than promised $. That list is not the note log.",
            "Dispute / exception — the balance is contested or blocked, not a normal late payment.",
          ],
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Notes cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Post the payment to the ledger. Record a partial on the PTP to update remaining, or mark kept after the books show it.",
            "Replace Customer 360. Notes are collector history; 360 is the health read.",
            "Show another tenant’s calls.",
            "Post a credit or cash application. The exception is the collector flag; the books still need the credit or cash match.",
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "Ask Mike about promises",
      blocks: [
        {
          type: "examples",
          items: [
            {
              title: "Who broke PTP",
              prompt: "Who broke promise-to-pay, and what is open versus broken PTP?",
              why: "Open versus broken dollars, plus recent notes.",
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
            "Tag invoices on the PTP when the promise is for specific bills. Exceeding promise can then compare those invoices.",
            "A customer-level PTP (no invoice tags) still counts in promised $ for that customer.",
            "Pause chase means stop stacking letters while the promise is still open — unless your desk policy says otherwise.",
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
            "Failed to load notes. — Confirm tenant + Collections and retry.",
            "Open notes is disabled. — Customer # is required.",
            "Promise is open on Notes but Open PTP $ is a dash. — The strip only counts open PTP with a follow-up date on or after today. Past-due open rows display as broken.",
            "Calendar date did not appear. — Confirm you saved a follow-up date, then open Task List → Calendar.",
          ],
        },
      ],
    },
  ],
};

export const COLLECTIONS_OVER_PROMISE_ARTICLE: HelpArticle = {
  slug: "over-promise",
  title: "Exceeding promise",
  summary:
    "Customers whose remaining open AR is greater than their non-kept promise-to-pay. Excess = open $ − promised $. Expand a customer to see the invoices.",
  sections: [
    {
      id: "what-it-is",
      heading: "What exceeding promise means",
      blocks: [
        {
          type: "p",
          text: "Exceeding promise at /collections/over-promise is the over-promise worklist. A customer appears when they have at least one open or broken PTP (not kept, not cancelled) and their open AR is greater than the sum of those promise amounts.",
        },
        {
          type: "ul",
          items: [
            "Open $ — remaining open AR for that customer, same aging book as Homepage.",
            "Promised $ — sum of that customer’s non-kept PTP (invoice-tagged and customer-level).",
            "Excess — open $ minus promised $. Include when excess is greater than zero.",
            "Follow-up / promise date — earliest follow-up date among those non-kept promises.",
            "Invoices — expand the customer to see the open invoices that make up Open $.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Broken is not the same as exceeding",
          text: "Broken PTP means the date passed (or someone marked it broken). Exceeding promise means the dollars still open are bigger than the dollars they promised. A customer can be both. Ask Mike “who broke PTP” versus “which invoices exceed promise” to keep the two lists straight.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open this list",
      blocks: [
        {
          type: "ul",
          items: [
            "Home’s Over-promise card or the manager-strip Exceeding promise cell is not zero.",
            "Someone promised $2,000 and still has $8,000 open — you need the gap, not just “they’re past due.”",
            "You want to write a letter or set a follow-up on the accounts that outgrew their PTP.",
          ],
        },
      ],
    },
    {
      id: "how-to-use",
      heading: "How to work the list",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Exceeding promise. Read invoices, customers, open $, promised $, and excess.",
            "Search customer name, customer #, or invoice # if you have a lead.",
            "Expand a customer for the invoice lines. Use Customer 360 when you need the health read.",
            "Jump to Letters to print, or Task List to put a date on the calendar. This page does not post cash.",
          ],
        },
        {
          type: "p",
          text: "Invoice-level rows still exist behind the scenes when a PTP lists invoice numbers: that invoice is over-promise when its open $ exceeds the non-kept promises that name it. The KPI and the table you see are the customer grain above.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What this list cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Post a payment or mark a PTP kept. Do that from Notes / the customer drawer after the books move.",
            "Replace Aging. Days past due can be current and the customer can still exceed promise.",
            "Show kept or cancelled promises in promised $.",
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "Ask Mike about over-promise",
      blocks: [
        {
          type: "examples",
          items: [
            {
              title: "Who exceeds PTP",
              prompt: "Which customers and invoices have open AR that exceeds promise-to-pay?",
              why: "Same worklist as this page — excess dollars first.",
            },
            {
              title: "Broken versus excess",
              prompt: "Who broke promise-to-pay, and what is open versus broken PTP?",
              why: "Date/status view. Compare it to the excess list; they are not identical.",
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
            "Empty list. — No customer currently has non-kept PTP with open AR greater than promised $. That can be healthy.",
            "Search returns nothing. — Clear q= or try customer # instead of a partial name.",
            "Strip shows exceeding invoices but the page is empty. — Refresh. Both read the same worklist; a stale tab can lag.",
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
            "Sort with your eyes by Excess. That is the gap you still have to collect.",
            "If promised $ looks low, the PTP may be invoice-tagged to bills that already closed — add a customer-level promise or retag.",
            "Mike’s over-promise tool is this page. He will not invent a gap the worklist does not compute.",
          ],
        },
      ],
    },
  ],
};

export const COLLECTIONS_ASK_MIKE_ARTICLE: HelpArticle = {
  slug: "ask-mike",
  title: "Ask Mike for Collections",
  summary:
    "Start with Mike before you hunt the worklists. In Collections he reads aging, letters, promises, notes, over-promise, letterhead, and the calendar — and only those numbers.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Ask Mike is here",
      blocks: [
        {
          type: "p",
          text: "Ask Mike is the chat button in the Collections rail (it says “AI” when the rail is collapsed). On Home it is also the large card and the Ask Mike Collections chip. Click it and a drawer opens from the right. A light Ask Mike desk strip sits on Aging, Task List, Exceeding promise, Letters, Letter types, Document settings, and Notes.",
        },
        {
          type: "p",
          text: "Mike is not a search box over the internet, and he is not a place to change data. He is the collector who already sits on your aging cards, letter history, and calendar — in one conversation.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Collections only",
          text: "Inside Ask Mike Collections he will not quote BI sales, inventory, or CRM pipeline. Switch products in the logo menu for those. He never mixes tenants.",
        },
      ],
    },
    {
      id: "when-to-ask",
      heading: "When to ask Mike first",
      blocks: [
        {
          type: "ul",
          items: [
            "You want a number now: past-due by bucket, open versus broken PTP, letters assigned / printed / emailed, overdue follow-ups.",
            "The question spans desks (“what should we chase today?” or “who exceeds promise?”).",
            "You are on Home and the KPI is enough — you do not need the full grid yet.",
            "You ask the same chase question every morning and want to save it or email it on a schedule.",
          ],
        },
        {
          type: "p",
          text: "Open the desk itself when you need to check invoices, print a pack, blast email, edit a letter type, upload letterhead, or type a call log. Mike will still point you at those screens.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to open Ask Mike",
      blocks: [
        {
          type: "ol",
          items: [
            "In the Collections rail, click Ask Mike — or the Ask Mike Collections card / chip on Home.",
            "On any Collections desk, use the Ask Mike desk strip. Ask opens the drawer; the five chips fill in a grounded question.",
            "Saved on the desk strip reruns a prompt you kept (including a scheduled email).",
            "From this Help article, use Open Ask Mike or Ask this on an example.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "If you do not see Ask Mike",
          text: "Your user needs the Ask Mike permission in User Master. Workspace Help is available to every signed-in tenant user; the chat drawer is not. Collections desks also need the Collections product. Ask a master user, then sign out and back in.",
        },
      ],
    },
    {
      id: "how-to-ask",
      heading: "How to ask a good question",
      blocks: [
        {
          type: "p",
          text: "Say the collections metric. Name the customer when you have one. One question at a time works better than a paragraph of follow-ups.",
        },
        {
          type: "ul",
          items: [
            "Strong: “Who is past due, and which aging buckets hold the most open AR?”",
            "Strong: “Who broke promise-to-pay?”",
            "Strong: “What follow-ups are overdue, due today, and coming up?”",
            "Weaker: “Tell me everything about collections.” Mike will guess which desk you meant.",
            "Weaker: “What’s our number?” — which number: aging, PTP, letters, or excess?",
          ],
        },
        {
          type: "ul",
          items: [
            "Press Enter to send. Shift+Enter starts a new line.",
            "Use a starter chip if you are new — those are the five questions Mike is built to answer on every Collections page.",
            "On a phone, tap Voice to dictate. Allow the microphone when the browser asks.",
            "Saved stores the text in the box. Ask Mike sends it. Schedule emails the answer on a cadence.",
          ],
        },
      ],
    },
    {
      id: "ask-only",
      heading: "Ask only — no Predict",
      blocks: [
        {
          type: "p",
          text: "Ask Mike BI and Ask Mike CRM have Ask and Predict. Collections stays on Ask only. There is no forecast mode for aging or PTP.",
        },
        {
          type: "ul",
          items: [
            "Ask — Mike queries live Collections desks and quotes booked numbers (open AR by bucket, letter history, PTP, calendar, excess).",
            "He will not label a stockout or pipeline-slip forecast from this product. Switch to Ask Mike BI or Ask Mike CRM and use Predict there.",
          ],
        },
      ],
    },
    {
      id: "what-he-can",
      heading: "What Mike can do",
      blocks: [
        {
          type: "p",
          text: "He only quotes what Collections already computes:",
        },
        {
          type: "ul",
          items: [
            "Aging — open AR by Current, 1-30, 30-60, 60-90, 90-120, 120+.",
            "Task List — follow-up queue and high-priority counts.",
            "Calendar — overdue, due today, upcoming follow-ups.",
            "Manager strip / Home KPIs — aging $, open PTP, letters sent, overdue follow-ups, exceeding promise.",
            "Letter history — assigned, printed, emailed (he does not send).",
            "Promises and notes — open versus broken PTP, recent call logs.",
            "Exceeding promise — invoices / customers whose open AR exceeds PTP.",
            "Document settings — sender name, whether a logo is set, letter type names (not template bodies).",
          ],
        },
      ],
    },
    {
      id: "what-he-cannot",
      heading: "What Mike cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Invent, estimate, or “ballpark” a balance. If a desk does not compute it, he says so.",
            "Change invoices, promises, letter templates, letterhead, or Workspace settings.",
            "Print a letter, blast email, or upload a logo. Those stay on their screens.",
            "See another tenant, or combine two companies.",
            "Answer BI sales, inventory, purchasing, GL, or CRM pipeline from inside Collections.",
            "Rewrite letter paragraphs or pick who to threaten. He will name the desk.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "When Mike says he does not have that",
          text: "Believe him. Open the Collections page he names, or switch products in the logo menu. Do not re-ask the same question hoping for a guess.",
        },
      ],
    },
    {
      id: "when-to-escalate",
      heading: "When to escalate",
      blocks: [
        {
          type: "ul",
          items: [
            "Stay with Mike — you need a KPI, a broken-PTP list, letter status, or the calendar split. Retry once if the drawer errors.",
            "Open the desk — you need to print, email, edit a template, set letterhead, or type a note.",
            "Ask a master user — you cannot see Ask Mike or Collections. That is a grant, not a Mike problem.",
            "Ask your company admin — every question fails with a “no model” / credentials message for every user on the tenant.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "What not to escalate",
          text: "A polite “I don’t have that — open Letters” is Mike working correctly. Re-asking, or paging an admin for a how-to, will not create a print pack.",
        },
      ],
    },
    {
      id: "examples",
      heading: "Questions that work",
      blocks: [
        {
          type: "p",
          text: "These match the five starter chips on every Collections desk.",
        },
        {
          type: "examples",
          items: [
            {
              title: "Who's past due",
              prompt: "Who is past due, and which aging buckets hold the most open AR?",
              why: "Aging Dashboard — days past due by bucket.",
            },
            {
              title: "Who broke PTP",
              prompt: "Who broke promise-to-pay, and what is open versus broken PTP?",
              why: "Promises and notes — open versus broken.",
            },
            {
              title: "Chase today",
              prompt: "What should we chase today on the collections calendar and overdue follow-up queue?",
              why: "Task List + calendar.",
            },
            {
              title: "Letter status",
              prompt: "What is collection letter status — how many were assigned, printed, or emailed, and for whom?",
              why: "Letter history. He does not send.",
            },
            {
              title: "Calendar follow-ups",
              prompt: "What follow-ups are overdue, due today, and coming up on the collections calendar?",
              why: "Follow-up dates on Task List.",
            },
          ],
        },
      ],
    },
    {
      id: "saved-and-mail",
      heading: "Saved questions and schedules",
      blocks: [
        {
          type: "ul",
          items: [
            "Save — stores the text in the box. Give it a short name.",
            "Run — sends that saved prompt again.",
            "Schedule — emails the answer on a cadence (the same mail job as Morning Brief).",
            "Desk strip Saved — same list as the drawer. Collections does not get a separate saved store.",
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
            "If a customer is already selected on Letters or Notes, Mike prefers that account unless you name a different one.",
            "Read the source chips under the answer (“from Collections Aging”). They open the desk that produced the number.",
            "Follow-ups work in the same chat. “Break that out for Acme” is better than starting over.",
            "Wrong product? BI questions in Collections get a polite redirect. Use the logo menu.",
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
            "“Ask Mike is not available for this user or tenant.” — Sign in, pick a tenant, confirm User Master granted Ask Mike and this tenant has Collections.",
            "The drawer never appears. — You are in the Collections rail (or Home), not collapsed past the button, and you have the Ask Mike grant. Refresh after a permission change.",
            "“Ask a question first.” — The box was empty. Type or tap a chip, then Ask.",
            "Credentials / “no model” errors. — Ask an admin. This is company setup, not your question.",
            "Mike could not reach the desks. — Use Retry. If it repeats, open the matching Collections page; the page may still load.",
            "Voice does nothing. — Allow the microphone, or type.",
            "Saved list is empty. — You can still ask live questions.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Still stuck?",
          text: "Open the matching article in this Help tab, or open the desk Mike names. Help is for how to use the product — it does not change permissions or data.",
        },
      ],
    },
  ],
};

export const COLLECTIONS_HELP_ARTICLES: HelpArticle[] = [
  COLLECTIONS_LANDING_ARTICLE,
  COLLECTIONS_AGING_ARTICLE,
  COLLECTIONS_LETTERS_ARTICLE,
  COLLECTIONS_LETTER_TYPES_ARTICLE,
  COLLECTIONS_LETTERHEAD_ARTICLE,
  COLLECTIONS_TASK_LIST_ARTICLE,
  COLLECTIONS_COLLECTORS_ARTICLE,
  COLLECTIONS_NOTES_PROMISES_ARTICLE,
  COLLECTIONS_OVER_PROMISE_ARTICLE,
  COLLECTIONS_ASK_MIKE_ARTICLE,
];
