-- On the ORIGINAL (2026-12-09) policies, each gap is open. Everything runs in one transaction that is
-- rolled back, so the stub data is unchanged for the after-tests.
\set ON_ERROR_STOP 1
BEGIN;
DO $$
DECLARE n int; j json;
BEGIN
  -- union: owner marks an unprocessed doc ready + shared
  PERFORM public.t_act('authenticated', 'aaaaaaaa-0000-4000-8000-000000000001');
  UPDATE public.union_documents SET status = 'ready', is_shared = true WHERE id = 'd0000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 1 THEN RAISE EXCEPTION 'probe: expected the old policy to allow status forging'; END IF;
  -- union: owner writes a chunk into a shared, ready doc
  INSERT INTO public.union_document_chunks (document_id, chunk_text, chunk_index) VALUES ('d0000000-0000-4000-8000-000000000002', 'poison', 9);
  -- union: submitter approves their own submission
  UPDATE public.union_rag_submissions SET status = 'live', admin_notes = 'ok' WHERE id = '50000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 1 THEN RAISE EXCEPTION 'probe: expected submission self-approval'; END IF;
  -- venue: pre-approved request with any keys
  INSERT INTO public.venue_change_requests (venue_id, user_id, request_type, proposed_changes, status, admin_note)
  VALUES ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'edit', '{"is_active": false}', 'approved', 'self');
  -- blog: like a draft someone else wrote, and read its count back
  j := public.toggle_blog_like('b0000000-0000-4000-8000-00000000d1af');
  IF (j->>'liked')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'probe: expected like on a draft'; END IF;
  -- blog: inflate a public post's like_count by deleting the own row directly and toggling again
  PERFORM public.toggle_blog_like('b0000000-0000-4000-8000-0000000000b1');
  DELETE FROM public.blog_likes WHERE post_id = 'b0000000-0000-4000-8000-0000000000b1';
  j := public.toggle_blog_like('b0000000-0000-4000-8000-0000000000b1');
  IF (j->>'like_count')::int <> 2 THEN RAISE EXCEPTION 'probe: expected like_count inflation to 2, got %', j; END IF;
  -- blog: log under another user's id
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-0000000000b1', 'view', NULL, NULL, NULL, 'bbbbbbbb-0000-4000-8000-000000000002');
  -- union: TRUNCATE is granted
  TRUNCATE public.union_rag_submissions;
  RESET ROLE;

  -- anon: read shared union docs, log a view on a draft, insert an event directly
  PERFORM public.t_act('anon', NULL);
  SELECT count(*) INTO n FROM public.union_documents; IF n < 1 THEN RAISE EXCEPTION 'probe: expected anon to read shared docs'; END IF;
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-00000000d1af', 'view');
  INSERT INTO public.blog_events (post_id, event_type, user_id) VALUES ('b0000000-0000-4000-8000-00000000d1af', 'view', 'aaaaaaaa-0000-4000-8000-000000000001');
  RESET ROLE;

  SELECT view_count INTO n FROM public.blog_posts WHERE id = 'b0000000-0000-4000-8000-00000000d1af';
  IF n <> 1 THEN RAISE EXCEPTION 'probe: expected the draft view_count raised by anon, got %', n; END IF;
  RAISE NOTICE 'PROBE OK: every gap is open on the original policies';
END $$;
ROLLBACK;
