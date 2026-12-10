-- supabase/manual/240_union_writes_through_api.preview.sql
-- READ-ONLY preview for supabase/migrations/240_union_writes_through_api.sql (task 33).
-- Run in the Supabase SQL editor of the shared project BEFORE the apply file. It changes nothing:
-- the whole file runs in a READ ONLY transaction and ends with ROLLBACK. It returns counts only,
-- never row contents.

BEGIN READ ONLY;

-- 1. The policies today. Expected on 2026-12-09 (read from pg_policies):
--      union_document_chunks  union_chunks_owner          ALL     {public}
--      union_document_chunks  union_chunks_shared_read    SELECT  {public}
--      union_documents        union_documents_owner       ALL     {public}
--      union_documents        union_documents_shared_read SELECT  {public}
--      union_rag_submissions  rag_submissions_owner       ALL     {public}
--    If this differs, stop and tell Claude: the rollback file restores the 2026-12-09 state.
SELECT tablename, policyname, cmd, roles::text, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('union_documents', 'union_document_chunks', 'union_rag_submissions')
ORDER BY tablename, policyname;

-- 2. How much the change covers.
SELECT count(*)                                              AS documents,
       count(*) FILTER (WHERE is_shared)                     AS shared,
       count(*) FILTER (WHERE is_shared AND status = 'ready') AS shared_ready_readable_without_sign_in_today
FROM public.union_documents;
SELECT count(*) AS chunks FROM public.union_document_chunks;
SELECT status, count(*) AS submissions FROM public.union_rag_submissions GROUP BY status ORDER BY status;

-- 3. Signs that the direct write path was used. Each should be 0; a non-zero count is worth a look
--    before or after the apply (the apply does not change existing rows).
SELECT count(*) AS ready_documents_without_chunks
FROM public.union_documents d
WHERE d.status = 'ready'
  AND NOT EXISTS (SELECT 1 FROM public.union_document_chunks c WHERE c.document_id = d.id);
SELECT count(*) AS chunks_with_no_embedding_at_all
FROM public.union_document_chunks
WHERE embedding IS NULL AND embedding_v2 IS NULL;
SELECT count(*) AS approved_or_live_submissions_without_a_document
FROM public.union_rag_submissions
WHERE status IN ('approved', 'live') AND document_id IS NULL;

-- 4. TRUNCATE grants today (expected: anon and authenticated on all three tables).
SELECT table_name, grantee
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND privilege_type = 'TRUNCATE' AND grantee IN ('anon', 'authenticated')
  AND table_name IN ('union_documents', 'union_document_chunks', 'union_rag_submissions')
ORDER BY 1, 2;

ROLLBACK;
