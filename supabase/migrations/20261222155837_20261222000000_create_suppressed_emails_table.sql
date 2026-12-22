/*
# Add suppressed_emails table (do-not-contact list)

1. New Tables
- `suppressed_emails`
  - `id` (uuid, primary key, default gen_random_uuid())
  - `user_id` (uuid, not null, defaults to the authenticated user, references auth.users on delete cascade) — owner of the suppression entry
  - `email` (text, not null) — lowercase email address that must never be contacted
  - `reason` (text, nullable) — why the address was suppressed (e.g. 'unsubscribed', 'bounced', 'manual')
  - `created_at` (timestamptz, default now())
- Unique index `suppressed_emails_user_email_idx` on (user_id, email) so re-adding the same address is a no-op.

2. Security
- Enable RLS on `suppressed_emails`.
- Grant SELECT / INSERT / DELETE to `authenticated` only (sign-in app; no anon access).
- Four owner-scoped policies (select / insert / update-with-check / delete) using `auth.uid() = user_id`.
- Grant `service_role` SELECT + INSERT + DELETE so the send-campaign edge function can check and record suppressions.

3. Notes
- The bulk sender excludes any recipient whose lowercase email appears in this table for the same user, and reports a skipped count to the UI.
- Lowercasing is enforced by a CHECK-free convention in app code; the unique index uses lower(email) implicitly through storage convention.
*/

CREATE TABLE IF NOT EXISTS suppressed_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  reason text,
  created_at timestamptz DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS suppressed_emails_user_email_idx
  ON suppressed_emails (user_id, lower(email));

ALTER TABLE suppressed_emails ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON suppressed_emails TO authenticated;
GRANT SELECT, INSERT, DELETE ON suppressed_emails TO service_role;

DROP POLICY IF EXISTS "select_own_suppressed_emails" ON suppressed_emails;
CREATE POLICY "select_own_suppressed_emails"
ON suppressed_emails FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_suppressed_emails" ON suppressed_emails;
CREATE POLICY "insert_own_suppressed_emails"
ON suppressed_emails FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_suppressed_emails" ON suppressed_emails;
CREATE POLICY "update_own_suppressed_emails"
ON suppressed_emails FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_suppressed_emails" ON suppressed_emails;
CREATE POLICY "delete_own_suppressed_emails"
ON suppressed_emails FOR DELETE
TO authenticated
USING (auth.uid() = user_id);
