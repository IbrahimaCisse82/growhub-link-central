-- Socle manquant : le type app_role et la table invitations ont été créés hors migrations
-- (directement dans la base Lovable). Sans eux, une base neuve (test, restauration) échoue
-- dès la première migration. Sans effet sur une base qui les possède déjà.
-- Les rôles ajoutés plus tard (project_manager, demo_user, staff, consultant_*) le sont
-- par leurs propres migrations (ADD VALUE IF NOT EXISTS).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                 WHERE t.typname = 'app_role' AND n.nspname = 'public') THEN
    CREATE TYPE public.app_role AS ENUM
      ('super_admin', 'coordinator', 'mentor', 'entrepreneur', 'evaluator', 'investor', 'funder');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  role public.app_role NOT NULL DEFAULT 'entrepreneur',
  token text NOT NULL UNIQUE DEFAULT encode(extensions.gen_random_bytes(32), 'hex'),
  status text NOT NULL DEFAULT 'pending',
  invited_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
