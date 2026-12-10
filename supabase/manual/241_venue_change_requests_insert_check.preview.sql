-- supabase/manual/241_venue_change_requests_insert_check.preview.sql
-- READ-ONLY preview for supabase/migrations/241_venue_change_requests_insert_check.sql (task 33).
-- Run in the Supabase SQL editor of the shared project BEFORE the apply file. READ ONLY transaction,
-- ends with ROLLBACK, returns counts only.

BEGIN READ ONLY;

-- 1. The policies today. Expected on 2026-12-09:
--      Authenticated users can submit venue change requests  INSERT  {authenticated}  with_check (auth.uid() = user_id)
--      Users can read their own venue change requests        SELECT  {authenticated}  qual (auth.uid() = user_id)
SELECT policyname, cmd, roles::text, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'venue_change_requests'
ORDER BY policyname;

-- 2. Requests by status.
SELECT status, request_type, count(*) AS requests
FROM public.venue_change_requests
GROUP BY status, request_type
ORDER BY status, request_type;

-- 3. Rows the new insert rule would have refused. The apply does not touch existing rows; these say
--    whether the direct path was used. The app's own inserts can only produce the last count (the API
--    does not limit keys; approval copies only the allowlisted ones).
SELECT count(*) AS reviewed_but_no_reviewer
FROM public.venue_change_requests
WHERE status <> 'pending' AND reviewed_by IS NULL;
SELECT count(*) AS delete_requests_with_changes
FROM public.venue_change_requests
WHERE request_type = 'delete' AND proposed_changes IS NOT NULL;
SELECT count(*) AS edit_requests_not_an_object
FROM public.venue_change_requests
WHERE request_type = 'edit' AND jsonb_typeof(proposed_changes) IS DISTINCT FROM 'object';
SELECT count(*) AS edit_requests_with_keys_outside_the_allowlist
FROM public.venue_change_requests r
WHERE r.request_type = 'edit' AND jsonb_typeof(r.proposed_changes) = 'object'
  AND EXISTS (
    SELECT 1 FROM jsonb_object_keys(r.proposed_changes) AS k(key)
    WHERE k.key <> ALL (ARRAY[
      'name', 'address', 'city', 'state', 'country', 'lat', 'lng',
      'venue_type', 'capacity', 'notes', 'knowledge_base', 'schematics_url'
    ])
  );

ROLLBACK;
