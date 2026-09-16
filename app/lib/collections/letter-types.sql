-- Collections letter type master: editable templates used by assign + PDF.
-- Seed Reminder / Past due / Final notice from the #119 hardcoded catalog.
-- Run as the Neon owner (neondb_owner) on DATABASE_URL, then GRANT SELECT/INSERT/UPDATE
-- to the app role. Replace authenticator if DATABASE_URL uses a different role.

CREATE TABLE IF NOT EXISTS public.collection_letter_types (
  id text PRIMARY KEY,
  name text NOT NULL,
  key text NOT NULL UNIQUE,
  subject text NOT NULL DEFAULT '',
  greeting text NOT NULL DEFAULT '',
  paragraphs jsonb NOT NULL DEFAULT '[]'::jsonb,
  closing text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  seeded boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collection_letter_types_active_sort_idx
  ON public.collection_letter_types (active, sort_order, name);

INSERT INTO public.collection_letter_types (
  id, name, key, subject, greeting, paragraphs, closing, active, seeded, sort_order
) VALUES
(
  'reminder',
  'Reminder',
  'reminder',
  'Friendly reminder — Invoice {invoiceId}',
  'Dear Accounts Payable,',
  '["This is a friendly reminder that invoice {invoiceId} remains outstanding.","Invoice date: {invoiceDate}. Original due date: {dueDate}. Current balance: {balance}.","Please remit payment at your earliest convenience. If payment has already been sent, thank you — no further action is needed."]'::jsonb,
  E'Sincerely,\nCollections\nMCubed Collections',
  true,
  true,
  10
),
(
  'past-due',
  'Past due',
  'past-due',
  'Past due notice — Invoice {invoiceId}',
  'Dear Accounts Payable,',
  '["Our records show that invoice {invoiceId} for {customerName} is past due.","Invoice date: {invoiceDate}. Due date: {dueDate}. Amount now due: {balance}. Days past due: {daysPastDue}.","Please remit the past-due balance immediately to bring this account current. Contact us if you need a copy of the invoice or want to arrange payment."]'::jsonb,
  E'Sincerely,\nCollections\nMCubed Collections',
  true,
  true,
  20
),
(
  'final-notice',
  'Final notice',
  'final-notice',
  'Final notice — Invoice {invoiceId}',
  'Dear Accounts Payable,',
  '["This is a final notice regarding invoice {invoiceId}. The balance of {balance} is seriously past due.","Invoice date: {invoiceDate}. Original due date: {dueDate}. Days past due: {daysPastDue}.","Please remit payment in full upon receipt of this letter. If we do not receive payment, we may refer this account for further collection action."]'::jsonb,
  E'Sincerely,\nCollections\nMCubed Collections',
  true,
  true,
  30
)
ON CONFLICT (id) DO NOTHING;

-- Run this file as neondb_owner. Replace authenticator if DATABASE_URL uses a different role.
GRANT SELECT, INSERT, UPDATE ON public.collection_letter_types TO authenticator;
