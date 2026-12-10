-- supabase/manual/242_blog_rpcs_check_visibility.rollback.sql
-- Undo supabase/migrations/242_blog_rpcs_check_visibility.sql: restores the three blog functions and
-- the blog_likes / blog_saves / blog_events policies exactly as they were on 2026-12-09 (function
-- bodies from pg_get_functiondef, policies from pg_policies, on the shared project). SHARED WITH
-- CENTENARIANOS. Run in the Supabase SQL editor, then NOTIFY pgrst, 'reload schema';. Safe to run
-- twice. Reopens the gaps that 242 closed.

BEGIN;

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

  IF EXISTS (SELECT 1 FROM blog_likes WHERE user_id = v_user_id AND post_id = p_post_id) THEN
    DELETE FROM blog_likes WHERE user_id = v_user_id AND post_id = p_post_id;
    UPDATE blog_posts SET like_count = GREATEST(0, like_count - 1) WHERE id = p_post_id;
    v_liked := false;
  ELSE
    INSERT INTO blog_likes(user_id, post_id) VALUES (v_user_id, p_post_id);
    UPDATE blog_posts SET like_count = like_count + 1 WHERE id = p_post_id;
    v_liked := true;
  END IF;

  SELECT like_count INTO v_count FROM blog_posts WHERE id = p_post_id;
  RETURN json_build_object('liked', v_liked, 'like_count', v_count);
END;
$function$;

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

  IF EXISTS (SELECT 1 FROM blog_saves WHERE user_id = v_user_id AND post_id = p_post_id) THEN
    DELETE FROM blog_saves WHERE user_id = v_user_id AND post_id = p_post_id;
    UPDATE blog_posts SET save_count = GREATEST(0, save_count - 1) WHERE id = p_post_id;
    v_saved := false;
  ELSE
    INSERT INTO blog_saves(user_id, post_id) VALUES (v_user_id, p_post_id);
    UPDATE blog_posts SET save_count = save_count + 1 WHERE id = p_post_id;
    v_saved := true;
  END IF;

  SELECT save_count INTO v_count FROM blog_posts WHERE id = p_post_id;
  RETURN json_build_object('saved', v_saved, 'save_count', v_count);
END;
$function$;

CREATE OR REPLACE FUNCTION public.log_blog_event(p_post_id uuid, p_event_type text, p_session_id text DEFAULT NULL::text, p_referrer text DEFAULT NULL::text, p_country text DEFAULT NULL::text, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO blog_events(post_id, event_type, session_id, referrer, country, user_id)
  VALUES (p_post_id, p_event_type, p_session_id, p_referrer, p_country, p_user_id);

  -- Atomically bump the denormalized view_count on the post for fast reads
  IF p_event_type = 'view' THEN
    UPDATE blog_posts SET view_count = view_count + 1 WHERE id = p_post_id;
  END IF;
END;
$function$;

DROP POLICY IF EXISTS "Users read their own likes" ON public.blog_likes;
DROP POLICY IF EXISTS "Users manage their own likes" ON public.blog_likes;
CREATE POLICY "Users manage their own likes" ON public.blog_likes
  FOR ALL USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users read their own saves" ON public.blog_saves;
DROP POLICY IF EXISTS "Users manage their own saves" ON public.blog_saves;
CREATE POLICY "Users manage their own saves" ON public.blog_saves
  FOR ALL USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Anyone can insert events" ON public.blog_events;
CREATE POLICY "Anyone can insert events" ON public.blog_events
  FOR INSERT WITH CHECK (true);

COMMIT;
