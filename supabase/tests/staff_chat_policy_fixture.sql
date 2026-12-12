-- Disposable fixture for Staff Communications RLS and migration tests.
-- Runs only in the ephemeral GitHub Actions PostgreSQL service.
\set ON_ERROR_STOP on

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;

ALTER TABLE public.admin_roles ADD COLUMN IF NOT EXISTS granted_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role text NOT NULL,
  permission_key text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY,
  first_name text,
  last_name text,
  profile_picture_url text
);

CREATE TABLE IF NOT EXISTS public.admin_presence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  is_online boolean NOT NULL DEFAULT false,
  last_seen timestamptz NOT NULL DEFAULT now(),
  status text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.admin_chat_messages ENABLE ROW LEVEL SECURITY;

INSERT INTO public.admin_roles(user_id, role_name, expires_at)
VALUES
  ('10000000-0000-0000-0000-000000000008','associate',NULL),
  ('10000000-0000-0000-0000-000000000010','manager',NULL),
  ('10000000-0000-0000-0000-000000000011','team_leader',NULL)
ON CONFLICT DO NOTHING;

-- User 12 is authenticated but deliberately has no administrator role or
-- Staff Communications permission, for least-privilege device enrollment tests.
INSERT INTO auth.users(id)
VALUES ('10000000-0000-0000-0000-000000000012')
ON CONFLICT DO NOTHING;

INSERT INTO public.profiles(id, first_name, last_name, profile_picture_url)
SELECT id, 'Staff', right(id::text, 2), NULL
FROM auth.users
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_has_permission(_permission text, _user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public
AS $function$
  SELECT COALESCE(public.is_global_admin(_user_id), false)
    OR EXISTS (
      SELECT 1
      FROM public.admin_roles ar
      JOIN public.role_permissions rp ON rp.role = ar.role_name
      WHERE ar.user_id = _user_id
        AND rp.permission_key = _permission
        AND rp.is_enabled
        AND (ar.expires_at IS NULL OR ar.expires_at > now())
    );
$function$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public
AS $$
  SELECT COALESCE(public.is_global_admin(auth.uid()), false);
$$;

CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  public boolean NOT NULL DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bucket_id, name)
);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;

CREATE OR REPLACE FUNCTION storage.foldername(name text)
RETURNS text[]
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE
    WHEN array_length(parts, 1) > 1 THEN parts[1:array_length(parts, 1)-1]
    ELSE ARRAY[]::text[]
  END
  FROM (SELECT string_to_array(name, '/') AS parts) AS path_parts;
$$;
