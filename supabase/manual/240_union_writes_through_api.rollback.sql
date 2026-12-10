-- supabase/manual/240_union_writes_through_api.rollback.sql
-- Undo supabase/migrations/240_union_writes_through_api.sql: restores the union RAG policies and
-- TRUNCATE grants exactly as they were on 2026-12-09 (read from pg_policies and
-- information_schema.role_table_grants on the shared project). Run in the Supabase SQL editor, then
-- NOTIFY pgrst, 'reload schema';. Safe to run twice. Reopens the gaps that 240 closed.

BEGIN;

DROP POLICY IF EXISTS union_documents_owner_read ON public.union_documents;
DROP POLICY IF EXISTS union_documents_owner ON public.union_documents;
CREATE POLICY union_documents_owner ON public.union_documents
  FOR ALL USING (user_id = auth.uid());

DROP POLICY IF EXISTS union_documents_shared_read ON public.union_documents;
CREATE POLICY union_documents_shared_read ON public.union_documents
  FOR SELECT USING (is_shared = true AND status = 'ready');

DROP POLICY IF EXISTS union_chunks_owner_read ON public.union_document_chunks;
DROP POLICY IF EXISTS union_chunks_owner ON public.union_document_chunks;
CREATE POLICY union_chunks_owner ON public.union_document_chunks
  FOR ALL USING (
    EXISTS (SELECT 1 FROM union_documents WHERE id = document_id AND user_id = auth.uid())
  );

DROP POLICY IF EXISTS union_chunks_shared_read ON public.union_document_chunks;
CREATE POLICY union_chunks_shared_read ON public.union_document_chunks
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM union_documents WHERE id = document_id AND is_shared = true AND status = 'ready')
  );

DROP POLICY IF EXISTS rag_submissions_owner_read ON public.union_rag_submissions;
DROP POLICY IF EXISTS rag_submissions_owner ON public.union_rag_submissions;
CREATE POLICY rag_submissions_owner ON public.union_rag_submissions
  FOR ALL USING (user_id = auth.uid());

GRANT TRUNCATE ON public.union_documents, public.union_document_chunks, public.union_rag_submissions
  TO anon, authenticated;

COMMIT;
