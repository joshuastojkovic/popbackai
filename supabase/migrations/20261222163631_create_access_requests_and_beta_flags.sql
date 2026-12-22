/*
# Private beta lockdown: access requests + bulk-send gate

1. New Tables
- `access_requests`
  - `id` (uuid, primary key)
  - `name` (text, not null) — requester's full name
  - `work_email` (text, not null) — work email for the invite
  - `company` (text, not null) — distributor / company name
  - `approx_accounts` (integer, null) — rough trade-account count
  - `status` (text, not null, default 'pending') — pending / approved / declined
  - `created_at` (timestamptz, default now())

2. Modified Tables
- `profiles`
  - `can_bulk_send` (boolean, not null, default false) — beta gate: only verified
    accounts may launch bulk campaign sends
  - `max_draft_rows` (integer, not null, default 25) — cap on rows per reactivation
    draft generation for beta accounts

3. Security
- Enable RLS on `access_requests`.
- Grant INSERT on `access_requests` to `anon, authenticated` (public request form);
  no SELECT grant to anon, so submitted requests stay private.
- Grant SELECT to `service_role` (admin review of requests).
- Policies: anon/authenticated INSERT only; owner-scoped SELECT excluded by design.
- No changes to existing `profiles` RLS or policies; the two new columns inherit
  the table's existing owner-scoped access.

4. Important Notes
- Existing profiles keep working: columns have defaults, no backfill needed.
- The landing page, signup page, and auth links are switched to the request form
  in the application code; sign-in remains for invited users.
*/

CREATE TABLE IF NOT EXISTS access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  work_email text NOT NULL,
  company text NOT NULL,
  approx_accounts integer,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE access_requests ENABLE ROW LEVEL SECURITY;

GRANT INSERT ON access_requests TO anon, authenticated;
GRANT SELECT ON access_requests TO service_role;

DROP POLICY IF EXISTS "Anyone can request access" ON access_requests;
CREATE POLICY "Anyone can request access"
ON access_requests FOR INSERT
TO anon, authenticated
WITH CHECK (true);

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS can_bulk_send boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS max_draft_rows integer NOT NULL DEFAULT 25;
