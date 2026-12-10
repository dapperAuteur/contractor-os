-- After 240-242: the gaps are closed and the app's paths still work. Runs in a transaction that is
-- rolled back. Any failed expectation raises and stops psql (ON_ERROR_STOP).
\set ON_ERROR_STOP 1
BEGIN;

CREATE OR REPLACE FUNCTION public.t_expect_error(sql text, code text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RAISE EXCEPTION 'expected SQLSTATE % but it succeeded: %', code, sql USING ERRCODE = 'XX000';
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE = 'XX000' THEN RAISE; END IF;
  IF SQLSTATE <> code THEN RAISE EXCEPTION 'expected SQLSTATE %, got % (%) for: %', code, SQLSTATE, SQLERRM, sql; END IF;
END $$;
GRANT EXECUTE ON FUNCTION public.t_expect_error(text, text) TO anon, authenticated;

DO $$
DECLARE n int; j json; A text := 'aaaaaaaa-0000-4000-8000-000000000001'; B text := 'bbbbbbbb-0000-4000-8000-000000000002';
BEGIN
  ------------------------------------------------------------------ 240 union
  PERFORM public.t_act('authenticated', A);
  SELECT count(*) INTO n FROM public.union_documents WHERE user_id = A::uuid; IF n <> 2 THEN RAISE EXCEPTION '240: owner should read own docs (got %)', n; END IF;
  UPDATE public.union_documents SET status = 'ready', is_shared = true WHERE id = 'd0000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION '240: owner could still forge status'; END IF;
  PERFORM public.t_expect_error($q$INSERT INTO public.union_documents (user_id, name) VALUES ('aaaaaaaa-0000-4000-8000-000000000001', 'x')$q$, '42501');
  PERFORM public.t_expect_error($q$INSERT INTO public.union_document_chunks (document_id, chunk_text, chunk_index) VALUES ('d0000000-0000-4000-8000-000000000002', 'poison', 9)$q$, '42501');
  UPDATE public.union_document_chunks SET chunk_text = 'poison';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION '240: owner could still edit chunks'; END IF;
  DELETE FROM public.union_document_chunks;
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION '240: owner could still delete chunks'; END IF;
  SELECT count(*) INTO n FROM public.union_document_chunks; IF n <> 1 THEN RAISE EXCEPTION '240: owner should read own chunks (got %)', n; END IF;
  UPDATE public.union_rag_submissions SET status = 'live';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION '240: submitter could still approve'; END IF;
  SELECT count(*) INTO n FROM public.union_rag_submissions; IF n <> 1 THEN RAISE EXCEPTION '240: submitter should read own submission'; END IF;
  PERFORM public.t_expect_error('TRUNCATE public.union_rag_submissions', '42501');
  RESET ROLE;

  PERFORM public.t_act('authenticated', B);
  SELECT count(*) INTO n FROM public.union_documents; IF n <> 1 THEN RAISE EXCEPTION '240: other user should read exactly the shared ready doc (got %)', n; END IF;
  SELECT count(*) INTO n FROM public.union_document_chunks; IF n <> 1 THEN RAISE EXCEPTION '240: other user should read shared chunks'; END IF;
  SELECT count(*) INTO n FROM public.union_rag_submissions; IF n <> 0 THEN RAISE EXCEPTION '240: other user read a submission'; END IF;
  RESET ROLE;

  PERFORM public.t_act('anon', NULL);
  SELECT count(*) INTO n FROM public.union_documents; IF n <> 0 THEN RAISE EXCEPTION '240: anon still reads shared docs'; END IF;
  SELECT count(*) INTO n FROM public.union_document_chunks; IF n <> 0 THEN RAISE EXCEPTION '240: anon still reads shared chunks'; END IF;
  RESET ROLE;

  PERFORM public.t_act('service_role', NULL);   -- the app's API path
  UPDATE public.union_documents SET status = 'ready' WHERE id = 'd0000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 1 THEN RAISE EXCEPTION '240: service role write must still work'; END IF;
  INSERT INTO public.union_document_chunks (document_id, chunk_text, chunk_index) VALUES ('d0000000-0000-4000-8000-000000000001', 'server', 0);
  INSERT INTO public.union_rag_submissions (user_id, file_url, file_name) VALUES (A::uuid, 'https://x/z.pdf', 'z.pdf');
  RESET ROLE;

  ------------------------------------------------------------------ 241 venue
  PERFORM public.t_act('authenticated', A);
  INSERT INTO public.venue_change_requests (venue_id, user_id, request_type, proposed_changes)
    VALUES ('e0000000-0000-4000-8000-000000000001', A::uuid, 'edit', '{"name": "Hall 2", "capacity": 300, "knowledge_base": "load-in at back"}');
  INSERT INTO public.venue_change_requests (venue_id, user_id, request_type) VALUES ('e0000000-0000-4000-8000-000000000001', A::uuid, 'delete');
  PERFORM public.t_expect_error($q$INSERT INTO public.venue_change_requests (venue_id, user_id, request_type, proposed_changes, status) VALUES ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'edit', '{"name":"x"}', 'approved')$q$, '42501');
  PERFORM public.t_expect_error($q$INSERT INTO public.venue_change_requests (venue_id, user_id, request_type, proposed_changes, reviewed_by) VALUES ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'edit', '{"name":"x"}', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, '42501');
  PERFORM public.t_expect_error($q$INSERT INTO public.venue_change_requests (venue_id, user_id, request_type, proposed_changes, admin_note) VALUES ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'edit', '{"name":"x"}', 'ok')$q$, '42501');
  PERFORM public.t_expect_error($q$INSERT INTO public.venue_change_requests (venue_id, user_id, request_type, proposed_changes) VALUES ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'edit', '{"name":"x","is_active":false}')$q$, '42501');
  PERFORM public.t_expect_error($q$INSERT INTO public.venue_change_requests (venue_id, user_id, request_type, proposed_changes) VALUES ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'edit', '"rename it"')$q$, '42501');
  PERFORM public.t_expect_error($q$INSERT INTO public.venue_change_requests (venue_id, user_id, request_type) VALUES ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'edit')$q$, '42501');
  PERFORM public.t_expect_error($q$INSERT INTO public.venue_change_requests (venue_id, user_id, request_type, proposed_changes) VALUES ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'delete', '{"name":"x"}')$q$, '42501');
  PERFORM public.t_expect_error($q$INSERT INTO public.venue_change_requests (venue_id, user_id, request_type) VALUES ('e0000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'delete')$q$, '42501');
  PERFORM public.t_expect_error($q$INSERT INTO public.venue_change_requests (venue_id, user_id, request_type) VALUES (NULL, 'aaaaaaaa-0000-4000-8000-000000000001', 'delete')$q$, '42501');
  SELECT count(*) INTO n FROM public.venue_change_requests; IF n <> 2 THEN RAISE EXCEPTION '241: owner should read own 2 requests (got %)', n; END IF;
  RESET ROLE;
  PERFORM public.t_act('service_role', NULL);   -- the app's API path is unchanged (any keys; approval filters)
  INSERT INTO public.venue_change_requests (venue_id, user_id, request_type, proposed_changes)
    VALUES ('e0000000-0000-4000-8000-000000000001', A::uuid, 'edit', '{"anything": 1}');
  RESET ROLE;

  ------------------------------------------------------------------ 242 blog
  PERFORM public.t_act('authenticated', A);
  PERFORM public.t_expect_error($q$SELECT public.toggle_blog_like('b0000000-0000-4000-8000-00000000d1af')$q$, 'P0002');
  PERFORM public.t_expect_error($q$SELECT public.toggle_blog_save('b0000000-0000-4000-8000-00000000d1af')$q$, 'P0002');
  PERFORM public.t_expect_error($q$SELECT public.toggle_blog_like('b0000000-0000-4000-8000-0000000005c2')$q$, 'P0002');
  PERFORM public.t_expect_error($q$SELECT public.toggle_blog_like('00000000-0000-4000-8000-000000000000')$q$, 'P0002');
  j := public.toggle_blog_like('b0000000-0000-4000-8000-0000000000b1');
  IF (j->>'liked')::boolean IS NOT TRUE OR (j->>'like_count')::int <> 1 THEN RAISE EXCEPTION '242: like on public post: %', j; END IF;
  -- the inflation round trip no longer works: a direct delete touches nothing, toggling unlikes
  DELETE FROM public.blog_likes WHERE post_id = 'b0000000-0000-4000-8000-0000000000b1';
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION '242: direct delete of a like still works'; END IF;
  PERFORM public.t_expect_error($q$INSERT INTO public.blog_likes (user_id, post_id) VALUES ('aaaaaaaa-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000005c1')$q$, '42501');
  PERFORM public.t_expect_error($q$INSERT INTO public.blog_saves (user_id, post_id) VALUES ('aaaaaaaa-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000005c1')$q$, '42501');
  SELECT count(*) INTO n FROM public.blog_likes WHERE user_id = A::uuid; IF n <> 1 THEN RAISE EXCEPTION '242: own like must stay readable (got %)', n; END IF;
  j := public.toggle_blog_like('b0000000-0000-4000-8000-0000000000b1');
  IF (j->>'liked')::boolean IS NOT FALSE OR (j->>'like_count')::int <> 0 THEN RAISE EXCEPTION '242: unlike: %', j; END IF;
  -- members-only and due scheduled posts are visible to a signed-in user
  j := public.toggle_blog_like('b0000000-0000-4000-8000-0000000000a0'); IF (j->>'liked')::boolean IS NOT TRUE THEN RAISE EXCEPTION '242: members post'; END IF;
  j := public.toggle_blog_save('b0000000-0000-4000-8000-0000000005c1'); IF (j->>'saved')::boolean IS NOT TRUE THEN RAISE EXCEPTION '242: scheduled-due save'; END IF;
  -- events from a signed-in user: own id kept, someone else's id dropped, members post counted
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-0000000000b1', 'view', 's1', NULL, 'US', A::uuid);
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-0000000000b1', 'view', 's1', NULL, 'US', B::uuid);
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-0000000000a0', 'view', 's1', NULL, 'US', A::uuid);
  PERFORM public.t_expect_error($q$INSERT INTO public.blog_events (post_id, event_type) VALUES ('b0000000-0000-4000-8000-0000000000b1', 'view')$q$, '42501');
  RESET ROLE;

  PERFORM public.t_act('anon', NULL);
  PERFORM public.t_expect_error($q$SELECT public.toggle_blog_like('b0000000-0000-4000-8000-0000000000b1')$q$, 'P0001');
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-00000000d1af', 'view');            -- hidden: ignored
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-00000000d1af', 'share_copy');      -- hidden: ignored
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-00000000d1af', 'blocked_visit', NULL, 'https://ref', 'US'); -- the page's record: kept
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-0000000000a0', 'view');            -- members-only, visitor: ignored
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-0000000000b1', 'view', NULL, NULL, NULL, 'aaaaaaaa-0000-4000-8000-000000000001'); -- visitor claiming A: stored NULL
  PERFORM public.log_blog_event('00000000-0000-4000-8000-000000000000', 'view');            -- unknown post: ignored, no error
  PERFORM public.t_expect_error($q$INSERT INTO public.blog_events (post_id, event_type) VALUES ('b0000000-0000-4000-8000-0000000000b1', 'view')$q$, '42501');
  RESET ROLE;

  PERFORM public.t_act('authenticated', B);   -- the author previews their own draft
  j := public.toggle_blog_like('b0000000-0000-4000-8000-00000000d1af'); IF (j->>'liked')::boolean IS NOT TRUE THEN RAISE EXCEPTION '242: author like own draft'; END IF;
  PERFORM public.log_blog_event('b0000000-0000-4000-8000-00000000d1af', 'view', NULL, NULL, NULL, B::uuid);
  SELECT count(*) INTO n FROM public.blog_events; IF n <> 6 THEN RAISE EXCEPTION '242: author should read the 6 events on own posts (got %)', n; END IF;
  RESET ROLE;

  -- Totals, as superuser
  SELECT count(*) INTO n FROM public.blog_events WHERE post_id = 'b0000000-0000-4000-8000-00000000d1af';
  IF n <> 2 THEN RAISE EXCEPTION '242: draft should have 2 events (blocked_visit + author view), got %', n; END IF;
  SELECT count(*) INTO n FROM public.blog_events WHERE post_id = 'b0000000-0000-4000-8000-00000000d1af' AND event_type = 'blocked_visit' AND user_id IS NULL AND referrer = 'https://ref';
  IF n <> 1 THEN RAISE EXCEPTION '242: blocked_visit record missing'; END IF;
  SELECT view_count INTO n FROM public.blog_posts WHERE id = 'b0000000-0000-4000-8000-00000000d1af';
  IF n <> 1 THEN RAISE EXCEPTION '242: draft view_count should be 1 (author only), got %', n; END IF;
  SELECT view_count INTO n FROM public.blog_posts WHERE id = 'b0000000-0000-4000-8000-0000000000b1';
  IF n <> 3 THEN RAISE EXCEPTION '242: public view_count should be 3, got %', n; END IF;
  SELECT count(*) INTO n FROM public.blog_events WHERE post_id = 'b0000000-0000-4000-8000-0000000000b1' AND user_id = A::uuid;
  IF n <> 1 THEN RAISE EXCEPTION '242: exactly one event under A (own id), got %', n; END IF;
  SELECT count(*) INTO n FROM public.blog_events WHERE user_id = B::uuid AND post_id <> 'b0000000-0000-4000-8000-00000000d1af';
  IF n <> 0 THEN RAISE EXCEPTION '242: an event was stored under B by someone else'; END IF;
  SELECT like_count INTO n FROM public.blog_posts WHERE id = 'b0000000-0000-4000-8000-00000000d1af';
  IF n <> 1 THEN RAISE EXCEPTION '242: draft like_count should be 1 (author), got %', n; END IF;

  RAISE NOTICE 'AFTER OK: 240, 241 and 242 behave as intended';
END $$;
ROLLBACK;
