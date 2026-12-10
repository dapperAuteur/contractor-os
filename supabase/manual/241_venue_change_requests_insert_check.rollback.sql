-- supabase/manual/241_venue_change_requests_insert_check.rollback.sql
-- Undo supabase/migrations/241_venue_change_requests_insert_check.sql: restores the insert policy and
-- TRUNCATE grants exactly as they were on 2026-12-09 (read from pg_policies). Run in the Supabase SQL
-- editor, then NOTIFY pgrst, 'reload schema';. Safe to run twice.

BEGIN;

DROP POLICY IF EXISTS "Authenticated users can submit venue change requests" ON public.venue_change_requests;
CREATE POLICY "Authenticated users can submit venue change requests"
  ON public.venue_change_requests FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

GRANT TRUNCATE ON public.venue_change_requests TO anon, authenticated;

COMMIT;
