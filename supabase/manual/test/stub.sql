-- supabase/manual/test/stub.sql: local stand-in for the shared project's objects that 240-242 touch (see run.sh).
-- Stub of the shared Supabase project's relevant objects, as read from the live catalog 2026-12-09.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

CREATE TABLE public.union_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id),
  name text NOT NULL, union_local text, doc_url text, doc_type text NOT NULL DEFAULT 'contract',
  is_shared boolean DEFAULT false, status text DEFAULT 'pending', error_msg text, page_count int,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE public.union_document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), document_id uuid NOT NULL REFERENCES public.union_documents(id) ON DELETE CASCADE,
  chunk_text text NOT NULL, chunk_index int NOT NULL, embedding float8[], created_at timestamptz DEFAULT now(), embedding_v2 float8[]);
CREATE TABLE public.union_rag_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id),
  file_url text NOT NULL, file_name text NOT NULL, union_local text, doc_type text NOT NULL DEFAULT 'contract',
  description text, coverage_dates text, status text NOT NULL DEFAULT 'pending', admin_notes text,
  document_id uuid REFERENCES public.union_documents(id) ON DELETE SET NULL, created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(), replaces_document_id uuid);
CREATE TABLE public.public_venues (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, is_active boolean DEFAULT true);
CREATE TABLE public.venue_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), venue_id uuid REFERENCES public.public_venues(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id), request_type text NOT NULL CHECK (request_type IN ('edit','delete')),
  proposed_changes jsonb, reason text, status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by uuid REFERENCES auth.users(id), reviewed_at timestamptz, admin_note text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.blog_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id), title text,
  visibility text NOT NULL DEFAULT 'draft', scheduled_at timestamptz, view_count int NOT NULL DEFAULT 0,
  like_count int NOT NULL DEFAULT 0, save_count int NOT NULL DEFAULT 0);
CREATE TABLE public.blog_likes (user_id uuid NOT NULL REFERENCES auth.users(id), post_id uuid NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE, created_at timestamptz DEFAULT now(), PRIMARY KEY (user_id, post_id));
CREATE TABLE public.blog_saves (user_id uuid NOT NULL REFERENCES auth.users(id), post_id uuid NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE, created_at timestamptz DEFAULT now(), PRIMARY KEY (user_id, post_id));
CREATE TABLE public.blog_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), post_id uuid NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE, event_type text NOT NULL, session_id text, referrer text, country text, user_id uuid, created_at timestamptz DEFAULT now());

ALTER TABLE public.union_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.union_document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.union_rag_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_venues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venue_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_saves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_events ENABLE ROW LEVEL SECURITY;

-- Supabase default grants (live: anon and authenticated hold every table privilege on these tables).
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;

-- Live policies that the SQL does not touch.
CREATE POLICY "Anonymous users can read public posts" ON public.blog_posts FOR SELECT
  USING ((auth.uid() IS NULL) AND ((visibility = 'public') OR ((visibility = 'scheduled') AND (scheduled_at <= now()))));
CREATE POLICY "Authenticated users can read non-private posts" ON public.blog_posts FOR SELECT
  USING ((auth.uid() IS NOT NULL) AND (auth.uid() <> user_id) AND ((visibility = ANY (ARRAY['public','authenticated_only'])) OR ((visibility = 'scheduled') AND (scheduled_at <= now()))));
CREATE POLICY "Authors can CRUD their own posts" ON public.blog_posts FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Like counts readable by all" ON public.blog_likes FOR SELECT USING (true);
CREATE POLICY "Save counts readable by all" ON public.blog_saves FOR SELECT USING (true);
CREATE POLICY "Authors can read their post events" ON public.blog_events FOR SELECT
  USING ((auth.uid() IS NOT NULL) AND (post_id IN (SELECT blog_posts.id FROM blog_posts WHERE (blog_posts.user_id = auth.uid()))));
CREATE POLICY "Users can read their own venue change requests" ON public.venue_change_requests FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Authenticated users can read active venues" ON public.public_venues FOR SELECT TO authenticated USING (is_active = true);

-- Fixed ids: A owns things, B is another user.
INSERT INTO auth.users VALUES ('aaaaaaaa-0000-4000-8000-000000000001'), ('bbbbbbbb-0000-4000-8000-000000000002');
INSERT INTO public.union_documents (id, user_id, name, is_shared, status) VALUES
  ('d0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'A private', false, 'processing'),
  ('d0000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'A shared ready', true, 'ready');
INSERT INTO public.union_document_chunks (document_id, chunk_text, chunk_index) VALUES
  ('d0000000-0000-4000-8000-000000000002', 'real text', 0);
INSERT INTO public.union_rag_submissions (id, user_id, file_url, file_name) VALUES
  ('50000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'https://x/y.pdf', 'y.pdf');
INSERT INTO public.public_venues (id, name) VALUES ('e0000000-0000-4000-8000-000000000001', 'Hall');
INSERT INTO public.blog_posts (id, user_id, title, visibility, scheduled_at) VALUES
  ('b0000000-0000-4000-8000-00000000d1af', 'bbbbbbbb-0000-4000-8000-000000000002', 'B draft', 'draft', NULL),
  ('b0000000-0000-4000-8000-0000000000b1', 'bbbbbbbb-0000-4000-8000-000000000002', 'B public', 'public', NULL),
  ('b0000000-0000-4000-8000-0000000000a0', 'bbbbbbbb-0000-4000-8000-000000000002', 'B members', 'authenticated_only', NULL),
  ('b0000000-0000-4000-8000-0000000005c1', 'bbbbbbbb-0000-4000-8000-000000000002', 'B scheduled due', 'scheduled', now() - interval '1 day'),
  ('b0000000-0000-4000-8000-0000000005c2', 'bbbbbbbb-0000-4000-8000-000000000002', 'B scheduled later', 'scheduled', now() + interval '1 day');
