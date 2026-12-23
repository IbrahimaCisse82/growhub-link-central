-- Double authentification exigée côté serveur pour les données des écrans d'administration
-- (jusqu'ici exigée seulement par l'interface, AdminRoute) : une session sans second facteur
-- ne peut plus lire ni modifier ces tables par l'API, même avec un rôle coordinateur.
-- Les écritures « techniques » restent possibles : journaux remplis par tous (client_error_log,
-- pii_access_log en insertion), déclencheurs SECURITY DEFINER (deleted_records, domain_events),
-- fonctions serveur (service_role, non soumis aux règles).
CREATE OR REPLACE FUNCTION public.session_aal2()
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT COALESCE(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

DO $do$
DECLARE t text;
BEGIN
  -- Lecture et modification réservées aux sessions aal2
  FOREACH t IN ARRAY ARRAY['webhook_configs','webhook_deliveries','deleted_records','data_processing_register','domain_events','api_keys'] LOOP
    IF to_regclass('public.'||t) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='admin_requires_aal2') THEN
      EXECUTE format('CREATE POLICY admin_requires_aal2 ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.session_aal2()) WITH CHECK (public.session_aal2())', t);
    END IF;
  END LOOP;
  -- Journaux : chacun peut y écrire, seule une session aal2 peut les lire, modifier ou effacer
  FOREACH t IN ARRAY ARRAY['client_error_log','pii_access_log'] LOOP
    IF to_regclass('public.'||t) IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='admin_read_requires_aal2') THEN
        EXECUTE format('CREATE POLICY admin_read_requires_aal2 ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (public.session_aal2())', t);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='admin_update_requires_aal2') THEN
        EXECUTE format('CREATE POLICY admin_update_requires_aal2 ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.session_aal2()) WITH CHECK (public.session_aal2())', t);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='admin_delete_requires_aal2') THEN
        EXECUTE format('CREATE POLICY admin_delete_requires_aal2 ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.session_aal2())', t);
      END IF;
    END IF;
  END LOOP;
END $do$;
