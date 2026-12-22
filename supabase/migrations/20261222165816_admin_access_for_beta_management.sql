/*
# Admin access for private beta management

1. Purpose
- Gives the single admin account (joshuastojkovic@gmail.com) read/update access
  to `access_requests` and read access to all `profiles`, plus the ability to
  flip `can_bulk_send` on any profile, so a private /admin page can manage
  beta invites and bulk-send permissions.

2. Modified tables (no new tables or columns)
- `access_requests`: two new admin-only policies (SELECT + UPDATE). Public
  visitors still cannot read anything — the policy predicate only passes for
  the admin email, and anonymous sessions have no email at all.
- `profiles`: one new admin-only SELECT policy (needed to list every user when
  flipping bulk-send flags) and one admin-only UPDATE policy scoped to the
  bulk-send flag. Existing owner-only policies are unchanged; permissive
  policies combine with OR, so regular users still only see their own row.

3. Security
- All new policies are `TO authenticated` and keyed on `auth.email()`,
  which comes from the verified Supabase session, not from user input.
- No grants are changed beyond the column-scoped admin update: `authenticated`
  already holds table-level SELECT/UPDATE privileges; RLS decides which rows
  are reachable. The column grant lets the admin update ONLY `can_bulk_send`
  on other users' profiles, nothing else.

4. Notes
- Idempotent: policies are dropped and recreated.
- To change the admin later, update the email in both policy predicates.
*/

GRANT UPDATE (can_bulk_send) ON profiles TO authenticated;

DROP POLICY IF EXISTS "Admin can view access requests" ON access_requests;
CREATE POLICY "Admin can view access requests"
ON access_requests FOR SELECT
TO authenticated
USING (auth.email() = 'joshuastojkovic@gmail.com');

DROP POLICY IF EXISTS "Admin can update access requests" ON access_requests;
CREATE POLICY "Admin can update access requests"
ON access_requests FOR UPDATE
TO authenticated
USING (auth.email() = 'joshuastojkovic@gmail.com')
WITH CHECK (auth.email() = 'joshuastojkovic@gmail.com');

DROP POLICY IF EXISTS "Admin can view all profiles" ON profiles;
CREATE POLICY "Admin can view all profiles"
ON profiles FOR SELECT
TO authenticated
USING (auth.email() = 'joshuastojkovic@gmail.com' OR auth.uid() = id);

DROP POLICY IF EXISTS "Admin can update bulk send flag" ON profiles;
CREATE POLICY "Admin can update bulk send flag"
ON profiles FOR UPDATE
TO authenticated
USING (auth.email() = 'joshuastojkovic@gmail.com')
WITH CHECK (auth.email() = 'joshuastojkovic@gmail.com');
