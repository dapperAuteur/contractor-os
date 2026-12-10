-- 242_blog_rpcs_check_visibility.sql
-- The blog like, save and event functions check that the caller can see the post, and the blog
-- counters change only through those functions (plan 19 item 3;
-- plans/bugs/01-authorization-gaps-2026-10-05.md, "Not done").
--
-- APPLY BY HAND in the Supabase SQL editor of the shared project (task 33), ONLY AFTER BAM HAS
-- APPROVED THE CENTENARIANOS SIDE (below):
--   1. supabase/manual/242_blog_rpcs_check_visibility.preview.sql   (read-only)
--   2. this file
--   3. NOTIFY pgrst, 'reload schema';
-- Rollback: supabase/manual/242_blog_rpcs_check_visibility.rollback.sql (restores the function bodies
-- and policies exactly as read from the live catalog on 2026-12-09).
--
-- SHARED WITH CENTENARIANOS. Both apps call these functions with the signed-in viewer's own Supabase
-- session (auth.uid() is the viewer, or NULL for a visitor), from the same code lineage (checked on
-- both origin/main branches, 2026-12-09):
--   - app/api/blog/[id]/like/route.ts   -> toggle_blog_like(p_post_id)
--   - app/api/blog/[id]/save/route.ts   -> toggle_blog_save(p_post_id)
--   - app/api/blog/events/route.ts      -> log_blog_event(..., p_user_id = the viewer's own id or NULL)
--   - app/blog/[username]/[slug]/page.tsx -> log_blog_event(event 'blocked_visit', no p_user_id) when
--     the viewer CANNOT see the post (the page shows "unavailable" and logs the attempt)
-- Neither app writes blog_likes, blog_saves or blog_events directly; they only read them. So every
-- current call keeps working the same way, with one exception by design: a like or save on a post the
-- viewer cannot see is refused (no page offers that button).
--
-- BEFORE (live 2026-12-09): the three functions are SECURITY DEFINER, executable by anon and
-- authenticated, and never look at blog_posts.visibility. The shared database holds 100 draft posts
-- and 8 public ones (count on 2026-12-09). Anyone could:
--   - like or save a draft or private post and read its like_count / save_count back;
--   - log 'view' events on a draft and raise its view_count;
--   - log events under another user's id (p_user_id was stored as given).
-- And the counters could be pushed past the real number on any post: a user could delete their own
-- blog_likes row directly ("Users manage their own likes" is FOR ALL), then call toggle_blog_like
-- again, which inserts a new row and adds 1 each round. The same holds for saves. "Anyone can insert
-- events" let anyone insert blog_events rows directly, with any user_id.
--
-- AFTER:
--   - Visible means what the blog_posts SELECT policies say: the author's own post; 'public'; a
--     'scheduled' post whose scheduled_at has passed; 'authenticated_only' for a signed-in viewer.
--   - toggle_blog_like / toggle_blog_save raise 'Post not found' (P0002) for a post the caller cannot
--     see, before touching anything.
--   - log_blog_event logs any event on a visible post; on a post the caller cannot see it logs only
--     'blocked_visit' (no counter changes) and ignores the rest; an unknown post id is ignored.
--     user_id is stored only when it is the caller's own id, otherwise NULL.
--   - blog_likes / blog_saves: the FOR ALL owner policies become SELECT-only (the public count read
--     policies stay). blog_events: the direct INSERT policy is dropped. The functions still write,
--     because SECURITY DEFINER bypasses RLS.
--
-- Not changed: view_count can still be raised on a visible post by repeated 'view' events (that is
-- how anonymous view counting works); blog_likes and blog_saves rows stay readable by everyone
-- ("... readable by all", a separate privacy question).
--
-- SAFE TO RUN TWICE: CREATE OR REPLACE FUNCTION with unchanged signatures (existing EXECUTE grants
-- are kept); DROP POLICY IF EXISTS before each CREATE POLICY.
-- Neon (plan 18): db/migrations/0002_functions_views.sql has its own versions of these functions (the
-- app passes the user id; there is no PostgREST on Neon). When the blog moves to Drizzle (Phase 3),
-- carry the same visibility rule into the app code. `npm run db:baseline:check` will report these
-- function bodies and policies until the next baseline regeneration.
-- COPY THIS FILE TO THE CENTENARIAN-OS REPO (SHARED_DB.md) once BAM approves.

BEGIN;

-- 1. toggle_blog_like -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_blog_like(p_post_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id UUID := auth.uid();
  v_liked   BOOLEAN;
  v_count   INT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Only a post this signed-in user can see (the blog_posts SELECT policies, 2026-12-09).
  IF NOT EXISTS (
    SELECT 1 FROM public.blog_posts bp
    WHERE bp.id = p_post_id
      AND (
        bp.user_id = v_user_id
        OR bp.visibility IN ('public', 'authenticated_only')
        OR (bp.visibility = 'scheduled' AND bp.scheduled_at <= now())
      )
  ) THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (SELECT 1 FROM public.blog_likes WHERE user_id = v_user_id AND post_id = p_post_id) THEN
    DELETE FROM public.blog_likes WHERE user_id = v_user_id AND post_id = p_post_id;
    UPDATE public.blog_posts SET like_count = GREATEST(0, like_count - 1) WHERE id = p_post_id;
    v_liked := false;
  ELSE
    INSERT INTO public.blog_likes(user_id, post_id) VALUES (v_user_id, p_post_id);
    UPDATE public.blog_posts SET like_count = like_count + 1 WHERE id = p_post_id;
    v_liked := true;
  END IF;

  SELECT like_count INTO v_count FROM public.blog_posts WHERE id = p_post_id;
  RETURN json_build_object('liked', v_liked, 'like_count', v_count);
END;
$function$;

-- 2. toggle_blog_save -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_blog_save(p_post_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id UUID := auth.uid();
  v_saved   BOOLEAN;
  v_count   INT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Only a post this signed-in user can see (the blog_posts SELECT policies, 2026-12-09).
  IF NOT EXISTS (
    SELECT 1 FROM public.blog_posts bp
    WHERE bp.id = p_post_id
      AND (
        bp.user_id = v_user_id
        OR bp.visibility IN ('public', 'authenticated_only')
        OR (bp.visibility = 'scheduled' AND bp.scheduled_at <= now())
      )
  ) THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (SELECT 1 FROM public.blog_saves WHERE user_id = v_user_id AND post_id = p_post_id) THEN
    DELETE FROM public.blog_saves WHERE user_id = v_user_id AND post_id = p_post_id;
    UPDATE public.blog_posts SET save_count = GREATEST(0, save_count - 1) WHERE id = p_post_id;
    v_saved := false;
  ELSE
    INSERT INTO public.blog_saves(user_id, post_id) VALUES (v_user_id, p_post_id);
    UPDATE public.blog_posts SET save_count = save_count + 1 WHERE id = p_post_id;
    v_saved := true;
  END IF;

  SELECT save_count INTO v_count FROM public.blog_posts WHERE id = p_post_id;
  RETURN json_build_object('saved', v_saved, 'save_count', v_count);
END;
$function$;

-- 3. log_blog_event -------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_blog_event(p_post_id uuid, p_event_type text, p_session_id text DEFAULT NULL::text, p_referrer text DEFAULT NULL::text, p_country text DEFAULT NULL::text, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid     UUID := auth.uid();
  v_visible BOOLEAN;
BEGIN
  -- Can this caller see the post? (The blog_posts SELECT policies, 2026-12-09; v_uid is NULL for a
  -- visitor.) No row: an unknown post id, nothing to log.
  SELECT (
           (v_uid IS NOT NULL AND bp.user_id = v_uid)
           OR bp.visibility = 'public'
           OR (bp.visibility = 'scheduled' AND bp.scheduled_at <= now())
           OR (v_uid IS NOT NULL AND bp.visibility = 'authenticated_only')
         ) IS TRUE
    INTO v_visible
    FROM public.blog_posts bp
   WHERE bp.id = p_post_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- A post the caller cannot see: only the page's 'blocked_visit' record, and no counter change.
  IF NOT v_visible AND p_event_type IS DISTINCT FROM 'blocked_visit' THEN
    RETURN;
  END IF;

  -- user_id only when it is the caller's own id; a visitor or another user's id stores NULL.
  INSERT INTO public.blog_events(post_id, event_type, session_id, referrer, country, user_id)
  VALUES (
    p_post_id, p_event_type, p_session_id, p_referrer, p_country,
    CASE WHEN v_uid IS NOT NULL AND p_user_id = v_uid THEN p_user_id END
  );

  -- Atomically bump the denormalized view_count on the post for fast reads (visible posts only)
  IF p_event_type = 'view' AND v_visible THEN
    UPDATE public.blog_posts SET view_count = view_count + 1 WHERE id = p_post_id;
  END IF;
END;
$function$;

-- 4. Counters change only through the functions above --------------------------------------------
DROP POLICY IF EXISTS "Users manage their own likes" ON public.blog_likes;
DROP POLICY IF EXISTS "Users read their own likes" ON public.blog_likes;
CREATE POLICY "Users read their own likes" ON public.blog_likes
  FOR SELECT USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users manage their own saves" ON public.blog_saves;
DROP POLICY IF EXISTS "Users read their own saves" ON public.blog_saves;
CREATE POLICY "Users read their own saves" ON public.blog_saves
  FOR SELECT USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Anyone can insert events" ON public.blog_events;

COMMIT;

-- Checks (read-only; run after the COMMIT):
--   SELECT tablename, policyname, cmd FROM pg_policies
--   WHERE schemaname = 'public' AND tablename IN ('blog_likes', 'blog_saves', 'blog_events') ORDER BY 1, 2;
--     expect: blog_events "Authors can read their post events" SELECT; blog_likes "Like counts readable
--     by all" SELECT and "Users read their own likes" SELECT; blog_saves the same two for saves.
--   SELECT proname, prosecdef FROM pg_proc
--   WHERE proname IN ('toggle_blog_like', 'toggle_blog_save', 'log_blog_event');
--     expect: 3 rows, prosecdef = true.
