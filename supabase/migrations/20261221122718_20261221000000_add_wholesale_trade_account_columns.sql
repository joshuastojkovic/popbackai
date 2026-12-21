/*
# Add wholesale trade-account and dual-angle reactivation draft columns

1. Plain-English summary
   PopbackAI is being repositioned from a local service/barber retention app into a
   B2B Wholesale & Distributor lapsed-account recovery tool. This migration adds the
   columns needed to store uploaded wholesale trade-account rows (from QuickBooks,
   Sage, NetSuite, Unleashed, Cin7, or Shopify B2B CSV exports) and the AI-generated
   dual-angle reactivation email drafts for each account.

2. Modified tables (new nullable columns only — no existing data is touched)
   - `clients` (the table that stores uploaded CSV rows, now wholesale trade accounts):
     - `company_name`         (text)    — trading name of the wholesale account
     - `contact_name`         (text)    — buyer / accounts contact at the company
     - `last_order_date`      (date)    — most recent order date
     - `last_sku_or_category` (text)    — last SKU or product category ordered
     - `avg_order_value`      (numeric) — average historical order value
     - `order_frequency_days` (integer) — typical days between orders
     - `rep_name`             (text)    — sales rep who owns the relationship
   - Draft fields (stored directly on the account row per the product spec):
     - `subject_a` / `body_a` (text)    — Angle A: straight operational restock check-in
     - `subject_b` / `body_b` (text)    — Angle B: margin / lead-time / price-lock angle
     - `days_since_last_order` (integer) — computed server-side at generation time
     - `is_overdue` (boolean, default false) — true when the gap exceeds the account's
       normal order frequency (or the 60-day lapsed default)

3. Security
   - No RLS policy changes: the existing `auth.uid() = user_id` policies on `clients`
     continue to apply unchanged. New columns inherit the table's existing policies.
   - No new grants needed: `authenticated` and `service_role` already hold table-level
     SELECT/INSERT/UPDATE on `clients`, which covers the new columns.

4. Important notes
   - All columns are nullable with no defaults (except `is_overdue`), so existing rows
     and existing application flows are unaffected.
   - Idempotent: uses `ADD COLUMN IF NOT EXISTS`, safe to re-run.
*/

ALTER TABLE clients ADD COLUMN IF NOT EXISTS company_name         text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS contact_name         text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS last_order_date      date;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS last_sku_or_category text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS avg_order_value      numeric;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS order_frequency_days integer;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS rep_name             text;

ALTER TABLE clients ADD COLUMN IF NOT EXISTS subject_a             text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS body_a                text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS subject_b             text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS body_b                text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS days_since_last_order integer;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS is_overdue            boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS clients_last_order_idx ON clients (user_id, last_order_date);
