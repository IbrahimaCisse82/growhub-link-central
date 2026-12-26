-- Complète la règle de lecture des tours reprise de Lovable (20261226100000) :
-- les évaluateurs attribués par tour (application_round_evaluators, funnels) et les chefs de projet / staff
-- pour les tours communs (project_id IS NULL) doivent voir le tour et sa grille de critères.
DROP POLICY IF EXISTS "Authenticated can read rounds" ON public.application_rounds;
CREATE POLICY "Authenticated can read rounds" ON public.application_rounds
  FOR SELECT TO authenticated
  USING (
    (select public.is_admin_or_coordinator((select auth.uid())))
    OR public.can_access_project((select auth.uid()), project_id)
    OR public.is_round_evaluator((select auth.uid()), id)
    OR (project_id IS NULL AND ((select public.has_role((select auth.uid()), 'project_manager'::public.app_role))
                                OR (select public.has_role((select auth.uid()), 'staff'::public.app_role))))
    OR EXISTS (SELECT 1 FROM public.round_judges rj WHERE rj.round_id = application_rounds.id AND rj.user_id = (select auth.uid()))
    OR EXISTS (SELECT 1 FROM public.applications a WHERE a.current_round_id = application_rounds.id
               AND (a.applicant_id = (select auth.uid()) OR a.evaluator_id = (select auth.uid())))
  );
