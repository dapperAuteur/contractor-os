-- supabase/manual/242_blog_rpcs_check_visibility.preview.sql
-- READ-ONLY preview for supabase/migrations/242_blog_rpcs_check_visibility.sql (task 33).
-- These tables and functions are SHARED WITH CENTENARIANOS. Run in the Supabase SQL editor of the
-- shared project BEFORE the apply file. READ ONLY transaction, ends with ROLLBACK, returns counts only.

BEGIN READ ONLY;

-- 1. The functions today. Expected on 2026-12-09: 3 rows, security_definer true,
--    config {search_path=public}, executable by anon and authenticated.
SELECT p.oid::regprocedure AS fn, p.prosecdef AS security_definer, p.proconfig, p.proacl::text
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('toggle_blog_like', 'toggle_blog_save', 'log_blog_event')
ORDER BY 1;

-- 2. The policies today. Expected on 2026-12-09:
--      blog_events  Anyone can insert events            INSERT  with_check true
--      blog_events  Authors can read their post events  SELECT
--      blog_likes   Like counts readable by all         SELECT  qual true
--      blog_likes   Users manage their own likes        ALL     qual (auth.uid() = user_id)
--      blog_saves   Save counts readable by all         SELECT  qual true
--      blog_saves   Users manage their own saves        ALL     qual (auth.uid() = user_id)
SELECT tablename, policyname, cmd, roles::text, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('blog_events', 'blog_likes', 'blog_saves')
ORDER BY tablename, policyname;

-- 3. Posts by visibility (2026-12-09: draft 100, public 8).
SELECT visibility, count(*) AS posts FROM public.blog_posts GROUP BY visibility ORDER BY visibility;

-- 4. Signs the old gaps were used. The apply does not change existing rows or counts; a non-zero
--    count here is a separate clean-up decision (a recount), not part of 242.
--    Likes and saves on a post the liker could not see:
SELECT count(*) AS likes_on_posts_hidden_from_the_liker
FROM public.blog_likes l JOIN public.blog_posts p ON p.id = l.post_id
WHERE NOT (p.user_id = l.user_id
           OR p.visibility IN ('public', 'authenticated_only')
           OR (p.visibility = 'scheduled' AND p.scheduled_at <= now()));
SELECT count(*) AS saves_on_posts_hidden_from_the_saver
FROM public.blog_saves s JOIN public.blog_posts p ON p.id = s.post_id
WHERE NOT (p.user_id = s.user_id
           OR p.visibility IN ('public', 'authenticated_only')
           OR (p.visibility = 'scheduled' AND p.scheduled_at <= now()));
--    Counters that disagree with the rows behind them:
SELECT count(*) FILTER (WHERE p.like_count <> (SELECT count(*) FROM public.blog_likes l WHERE l.post_id = p.id)) AS posts_like_count_drift,
       count(*) FILTER (WHERE p.save_count <> (SELECT count(*) FROM public.blog_saves s WHERE s.post_id = p.id)) AS posts_save_count_drift
FROM public.blog_posts p;
--    Non-blocked events on drafts by someone other than the author (anonymous ones included):
SELECT e.event_type, count(*) AS events_on_drafts_not_by_the_author
FROM public.blog_events e JOIN public.blog_posts p ON p.id = e.post_id
WHERE p.visibility = 'draft' AND e.event_type <> 'blocked_visit'
  AND e.user_id IS DISTINCT FROM p.user_id
GROUP BY e.event_type ORDER BY e.event_type;

ROLLBACK;
