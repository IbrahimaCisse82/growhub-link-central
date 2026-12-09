-- Rétablit les règles d'ÉCRITURE supprimées le 08/03/2026 (migration 20260308211821 :
-- DROP "Admins manage <table>") et jamais recréées par les migrations suivantes, qui
-- n'ont remis que des règles de LECTURE. Constaté le 09/12/2026 en rejouant les
-- migrations sur une base vierge : création de programmes, subventions, budgets,
-- jalons, risques, cohortes, entreprises… refusée à tous, administrateurs compris.
--
-- Logique reprise de l'existant :
--   * administrateurs et coordinateurs : gestion complète (règle d'origine) ;
--   * chef de projet : jalons, risques, budgets et fiche des projets auxquels il a accès
--     (hors lecteur restreint, ex. bailleur) ;
--   * chaque utilisateur : ses propres inscriptions, candidatures, entreprise, profil mentor.
-- Les règles restrictives de cloisonnement démo restent en place.

-- 1. Administrateurs et coordinateurs
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'portfolios','programs','projects','grants','budgets','milestones','risks','cohorts',
    'startups','applications','events','event_registrations','courses','course_enrollments',
    'resources','mentor_profiles','invitations'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Admins manage ' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated
         USING (public.is_admin_or_coordinator(auth.uid()))
         WITH CHECK (public.is_admin_or_coordinator(auth.uid()))',
      'Admins manage ' || t, t);
  END LOOP;
END $$;

-- 2. Chef de projet sur ses projets
CREATE OR REPLACE FUNCTION public.can_edit_project(_user_id uuid, _project_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT _project_id IS NOT NULL
     AND public.has_role(_user_id, 'project_manager')
     AND public.can_access_project(_user_id, _project_id)
     AND NOT public.is_restricted_project_viewer(_user_id, _project_id)
$$;
REVOKE EXECUTE ON FUNCTION public.can_edit_project(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_project(uuid, uuid) TO authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['milestones','risks','budgets'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Project managers manage ' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated
         USING (public.can_edit_project(auth.uid(), project_id))
         WITH CHECK (public.can_edit_project(auth.uid(), project_id))',
      'Project managers manage ' || t, t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "Project managers update projects" ON public.projects;
CREATE POLICY "Project managers update projects" ON public.projects FOR UPDATE TO authenticated
  USING (public.can_edit_project(auth.uid(), id))
  WITH CHECK (public.can_edit_project(auth.uid(), id));

-- 3. Libre-service de chaque utilisateur
DROP POLICY IF EXISTS "Users manage own event registrations" ON public.event_registrations;
CREATE POLICY "Users manage own event registrations" ON public.event_registrations FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users manage own course enrollments" ON public.course_enrollments;
CREATE POLICY "Users manage own course enrollments" ON public.course_enrollments FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users manage own mentor profile" ON public.mentor_profiles;
CREATE POLICY "Users manage own mentor profile" ON public.mentor_profiles FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Applicants submit own applications" ON public.applications;
CREATE POLICY "Applicants submit own applications" ON public.applications FOR INSERT TO authenticated
  WITH CHECK (applicant_id = auth.uid());

DROP POLICY IF EXISTS "Founders create own startup" ON public.startups;
CREATE POLICY "Founders create own startup" ON public.startups FOR INSERT TO authenticated
  WITH CHECK (founder_id = auth.uid());

DROP POLICY IF EXISTS "Founders update own startup" ON public.startups;
CREATE POLICY "Founders update own startup" ON public.startups FOR UPDATE TO authenticated
  USING (public.is_startup_founder(auth.uid(), id))
  WITH CHECK (public.is_startup_founder(auth.uid(), id));
