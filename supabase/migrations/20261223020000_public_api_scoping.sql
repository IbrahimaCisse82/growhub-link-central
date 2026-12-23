-- Sécurité de l'API publique (fonction public-api, clés lv_<prefix>_<secret>)
-- 1) Création et modification des clés réservées à l'administration (admin / coordinateur) :
--    auparavant tout compte connecté pouvait se créer une clé avec n'importe quelle portée.
--    Le propriétaire garde la lecture de ses clés.
DROP POLICY IF EXISTS "Owners manage their api keys" ON public.api_keys;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='api_keys' AND policyname='api_keys_read_own_or_admin') THEN
    CREATE POLICY api_keys_read_own_or_admin ON public.api_keys FOR SELECT TO authenticated
      USING (user_id = auth.uid() OR public.is_admin_or_coordinator(auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='api_keys' AND policyname='api_keys_admin_write') THEN
    CREATE POLICY api_keys_admin_write ON public.api_keys FOR ALL TO authenticated
      USING (public.is_admin_or_coordinator(auth.uid())) WITH CHECK (public.is_admin_or_coordinator(auth.uid()));
  END IF;
END $do$;

-- 2) Données servies par l'API : celles que le propriétaire de la clé peut voir dans l'application
--    (mêmes conditions que les règles de lecture de grants et startups), au lieu de tout renvoyer.
--    Exécutables uniquement par la fonction serveur (service_role) : elles prennent un identifiant en paramètre.
CREATE OR REPLACE FUNCTION public.api_visible_grants(_user uuid, _limit int DEFAULT 50)
RETURNS TABLE (id uuid, name text, code text, organization text, status text, amount_total numeric, amount_disbursed numeric, project_id uuid, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.id, g.name::text, g.code::text, g.organization::text, g.status::text, g.amount_total, g.amount_disbursed, g.project_id, g.created_at
  FROM public.grants g
  WHERE (public.is_admin_or_coordinator(_user)
     OR public.can_access_grant(_user, g.id)
     OR (g.project_id IS NOT NULL AND g.project_id IN (SELECT public.user_accessible_projects(_user)))
     OR (g.program_id IS NOT NULL AND g.program_id IN (SELECT public.user_accessible_programs(_user)))
     OR public.has_scoped_role(_user, 'funder'::app_role, 'grant', g.id))
    AND COALESCE(g.is_demo, false) = COALESCE(public.is_demo_user(_user), false)
  ORDER BY g.created_at DESC
  LIMIT LEAST(GREATEST(_limit, 1), 200)
$$;

CREATE OR REPLACE FUNCTION public.api_visible_startups(_user uuid, _limit int DEFAULT 50)
RETURNS TABLE (id uuid, name text, sector text, stage text, cohort_id uuid, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.name::text, s.sector::text, s.stage::text, s.cohort_id, s.created_at
  FROM public.startups s
  WHERE (public.is_admin_or_coordinator(_user)
     OR public.has_role(_user, 'project_manager'::app_role)
     OR public.has_role(_user, 'investor'::app_role)
     OR s.founder_id = _user
     OR public.is_startup_member(_user, s.id)
     OR EXISTS (SELECT 1 FROM public.mentor_matches mm WHERE mm.startup_id = s.id
                AND (mm.mentor_id = _user OR mm.mentor_id IN (SELECT mp.id FROM public.mentor_profiles mp WHERE mp.user_id = _user))))
    AND COALESCE(s.is_demo, false) = COALESCE(public.is_demo_user(_user), false)
  ORDER BY s.created_at DESC
  LIMIT LEAST(GREATEST(_limit, 1), 200)
$$;

REVOKE EXECUTE ON FUNCTION public.api_visible_grants(uuid, int), public.api_visible_startups(uuid, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_visible_grants(uuid, int), public.api_visible_startups(uuid, int) TO service_role;
