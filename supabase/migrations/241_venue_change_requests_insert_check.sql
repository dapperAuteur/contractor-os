-- 241_venue_change_requests_insert_check.sql
-- Tighten what a signed-in user can insert into venue_change_requests directly (plan 19 item 3;
-- plans/bugs/01-authorization-gaps-2026-10-05.md, "Not done").
--
-- APPLY BY HAND in the Supabase SQL editor of the shared project (task 33):
--   1. supabase/manual/241_venue_change_requests_insert_check.preview.sql   (read-only)
--   2. this file
--   3. NOTIFY pgrst, 'reload schema';
-- Rollback: supabase/manual/241_venue_change_requests_insert_check.rollback.sql.
--
-- WHO USES THIS TABLE: Work.WitUS only (CentenarianOS origin/main c0f3df52 has no reference to it).
-- Work.WitUS inserts through POST /api/venues/[id]/request and reviews through
-- /api/admin/venue-requests/[id], both with the service role, which bypasses RLS. So this changes
-- nothing the app does.
--
-- BEFORE: the insert policy checked only auth.uid() = user_id. Through PostgREST a user could insert
-- a request that was already 'approved' or 'rejected' with reviewed_by, reviewed_at and admin_note of
-- their choosing, and any proposed_changes (any JSON, any keys). The approve route copies only the
-- allowlisted columns (VENUE_EDITABLE_FIELDS, 6e4c281) and only picks up pending requests, so this is
-- lower risk: forged history and junk keys, not a venue takeover.
--
-- AFTER: a direct insert must be the caller's own, pending, unreviewed request for a venue:
--   - 'delete' carries no proposed_changes;
--   - 'edit' carries a JSON object whose keys are all in the approve route's VENUE_EDITABLE_FIELDS
--     (app/api/admin/venue-requests/[id]/route.ts; keep the two lists the same).
-- TRUNCATE is revoked from anon and authenticated (defense in depth).
--
-- SAFE TO RUN TWICE: DROP POLICY IF EXISTS, then CREATE POLICY with the same name; REVOKE is idempotent.
-- Neon: policies are comments only in db/migrations; no Neon change.
-- COPY THIS FILE TO THE CENTENARIAN-OS REPO (SHARED_DB.md) once BAM approves (CentOS code is unchanged).

BEGIN;

DROP POLICY IF EXISTS "Authenticated users can submit venue change requests" ON public.venue_change_requests;
CREATE POLICY "Authenticated users can submit venue change requests"
  ON public.venue_change_requests FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND venue_id IS NOT NULL
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND admin_note IS NULL
    AND (
      (request_type = 'delete' AND proposed_changes IS NULL)
      OR (
        request_type = 'edit'
        AND jsonb_typeof(proposed_changes) = 'object'
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_object_keys(proposed_changes) AS k(key)
          WHERE k.key <> ALL (ARRAY[
            'name', 'address', 'city', 'state', 'country', 'lat', 'lng',
            'venue_type', 'capacity', 'notes', 'knowledge_base', 'schematics_url'
          ])
        )
      )
    )
  );

REVOKE TRUNCATE ON public.venue_change_requests FROM anon, authenticated;

COMMIT;

-- Check (read-only; run after the COMMIT). Expect one INSERT policy whose with_check names 'pending':
--   SELECT policyname, cmd, roles, with_check FROM pg_policies
--   WHERE schemaname = 'public' AND tablename = 'venue_change_requests' ORDER BY 1;
