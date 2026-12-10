-- 240_union_writes_through_api.sql
-- Close the direct PostgREST write paths on the union RAG tables (plan 19 item 3;
-- plans/bugs/01-authorization-gaps-2026-10-05.md, "Not done").
--
-- APPLY BY HAND in the Supabase SQL editor of the shared project (task 33):
--   1. supabase/manual/240_union_writes_through_api.preview.sql   (read-only: state before)
--   2. this file
--   3. NOTIFY pgrst, 'reload schema';
-- Rollback: supabase/manual/240_union_writes_through_api.rollback.sql (restores the policies as they
-- were on 2026-12-09, read from pg_policies).
--
-- WHO USES THESE TABLES: Work.WitUS only. CentenarianOS code (origin/main c0f3df52, 2026-12-09) has no
-- reference to union_documents, union_document_chunks or union_rag_submissions. Every Work.WitUS read
-- and write of them goes through an API route with the service role, which bypasses RLS (checked
-- 2026-12-09: app/api/contractor/union/*, app/api/admin/union-*, app/api/admin/union/reembed,
-- lib/union/supabase-chunk-store.ts). So this changes nothing either app does. It removes what a
-- signed-in browser could do by calling PostgREST directly with the public anon key and its own
-- session:
--   - union_documents_owner was FOR ALL USING (user_id = auth.uid()) with no WITH CHECK: an owner could
--     set status = 'ready' and is_shared = true on a row the server never processed.
--   - union_chunks_owner was FOR ALL: the owner of a shared, ready document could insert, edit or
--     delete its chunks (text and embedding vectors) directly. A hand-made vector can be placed to
--     match any question in every user's union chat. The app sends a shared document's replacement
--     through admin approval (app/api/contractor/union/documents/[id]/replace); this path skipped it.
--   - rag_submissions_owner was FOR ALL: a submitter could set status, admin_notes, document_id,
--     replaces_document_id and file_url on their own submission. The admin approve route re-checks
--     replaces_document_id and file_url since 2026-10-05 (6e4c281); status and notes were still open.
--   - union_documents_shared_read and union_chunks_shared_read were TO public, which includes anon:
--     anyone holding the public anon key (it ships in the JS bundle) could read every shared union
--     document and its text without signing in. Shared documents are meant for signed-in crew.
--
-- AFTER: owners can read their own rows in all three tables; signed-in users can read shared, ready
-- documents and their chunks; no browser role can insert, update or delete. Writes go through the API.
-- TRUNCATE is revoked from anon and authenticated (defense in depth, as 206 did for profiles).
--
-- SAFE TO RUN TWICE: DROP POLICY IF EXISTS before each CREATE POLICY; REVOKE is idempotent.
-- Neon (plan 18): db/migrations carries these policies as comments only (no RLS roles on Neon), so there
-- is no Neon change. `npm run db:baseline:check` will report the new policy names until the next
-- baseline regeneration.
-- COPY THIS FILE TO THE CENTENARIAN-OS REPO (SHARED_DB.md) once BAM approves (CentOS code is unchanged).

BEGIN;

-- 1. union_documents ----------------------------------------------------------------------------
DROP POLICY IF EXISTS union_documents_owner ON public.union_documents;
DROP POLICY IF EXISTS union_documents_owner_read ON public.union_documents;
CREATE POLICY union_documents_owner_read ON public.union_documents
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS union_documents_shared_read ON public.union_documents;
CREATE POLICY union_documents_shared_read ON public.union_documents
  FOR SELECT TO authenticated
  USING (is_shared = true AND status = 'ready');

-- 2. union_document_chunks ----------------------------------------------------------------------
DROP POLICY IF EXISTS union_chunks_owner ON public.union_document_chunks;
DROP POLICY IF EXISTS union_chunks_owner_read ON public.union_document_chunks;
CREATE POLICY union_chunks_owner_read ON public.union_document_chunks
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.union_documents d
      WHERE d.id = union_document_chunks.document_id AND d.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS union_chunks_shared_read ON public.union_document_chunks;
CREATE POLICY union_chunks_shared_read ON public.union_document_chunks
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.union_documents d
      WHERE d.id = union_document_chunks.document_id AND d.is_shared = true AND d.status = 'ready'
    )
  );

-- 3. union_rag_submissions ----------------------------------------------------------------------
DROP POLICY IF EXISTS rag_submissions_owner ON public.union_rag_submissions;
DROP POLICY IF EXISTS rag_submissions_owner_read ON public.union_rag_submissions;
CREATE POLICY rag_submissions_owner_read ON public.union_rag_submissions
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 4. Defense in depth -----------------------------------------------------------------------------
REVOKE TRUNCATE ON public.union_documents, public.union_document_chunks, public.union_rag_submissions
  FROM anon, authenticated;

COMMIT;

-- Checks (read-only; run after the COMMIT). Expect 5 rows, every one cmd = SELECT, roles = {authenticated}:
--   SELECT tablename, policyname, cmd, roles FROM pg_policies
--   WHERE schemaname = 'public'
--     AND tablename IN ('union_documents', 'union_document_chunks', 'union_rag_submissions')
--   ORDER BY 1, 2;
