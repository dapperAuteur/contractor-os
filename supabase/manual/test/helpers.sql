-- Test helpers (superuser). act(role, uid) switches role and auth.uid() for the rest of the transaction.
CREATE OR REPLACE FUNCTION public.t_act(r text, uid text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  EXECUTE format('SET LOCAL ROLE %I', r);
END $$;
GRANT EXECUTE ON FUNCTION public.t_act(text, text) TO anon, authenticated, service_role;

-- A snapshot of everything the three files touch, for before/after comparison.
CREATE OR REPLACE VIEW public.t_snapshot AS
SELECT 'policy' AS kind, tablename || ' | ' || policyname || ' | ' || permissive || ' | ' || roles::text || ' | ' || cmd
       || ' | ' || coalesce(qual, '-') || ' | ' || coalesce(with_check, '-') AS item
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('union_documents','union_document_chunks','union_rag_submissions','venue_change_requests','blog_likes','blog_saves','blog_events')
UNION ALL
SELECT 'function', p.oid::regprocedure::text || ' | ' || md5(pg_get_functiondef(p.oid)) || ' | ' || coalesce(p.proacl::text, '-')
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('toggle_blog_like','toggle_blog_save','log_blog_event')
UNION ALL
SELECT 'grant', table_name || ' | ' || grantee || ' | ' || string_agg(privilege_type, ',' ORDER BY privilege_type)
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND grantee IN ('anon','authenticated')
  AND table_name IN ('union_documents','union_document_chunks','union_rag_submissions','venue_change_requests','blog_likes','blog_saves','blog_events')
GROUP BY table_name, grantee;
