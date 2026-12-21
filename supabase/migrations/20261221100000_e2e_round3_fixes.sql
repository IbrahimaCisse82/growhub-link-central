-- Troisième passage du parcours multi-profils : trois trous restants. Aucune suppression.

-- 1. Évaluation des candidatures : seul l'évaluateur désigné, un évaluateur de la plateforme
--    ou le chef de projet du projet peut noter (avant : tout compte connecté, bailleur compris).
CREATE OR REPLACE FUNCTION public.can_evaluate_application(_user_id uuid, _application_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.is_admin_or_coordinator(_user_id)
      OR public.has_role(_user_id, 'evaluator')
      OR EXISTS (SELECT 1 FROM public.applications a
                 WHERE a.id = _application_id
                   AND (a.evaluator_id = _user_id
                        OR (a.project_id IS NOT NULL AND public.can_edit_project(_user_id, a.project_id))))
$$;

ALTER POLICY "Users can create own evaluations" ON public.application_evaluations
  WITH CHECK (evaluator_id = auth.uid() AND public.can_evaluate_application(auth.uid(), application_id));
ALTER POLICY "Users can update own evaluations" ON public.application_evaluations
  USING (evaluator_id = auth.uid() AND public.can_evaluate_application(auth.uid(), application_id))
  WITH CHECK (evaluator_id = auth.uid() AND public.can_evaluate_application(auth.uid(), application_id));

-- 2. Mesures de suivi-évaluation : saisies par ceux qui pilotent le projet ou la subvention
--    (avant : tout compte pouvait en créer en se déclarant auteur, et le bailleur aussi).
ALTER POLICY me_measurements_modify_owner ON public.me_measurements
  USING ((project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id))
         OR (grant_id IS NOT NULL AND public.can_edit_grant(auth.uid(), grant_id)))
  WITH CHECK ((project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id))
              OR (grant_id IS NOT NULL AND public.can_edit_grant(auth.uid(), grant_id)));

-- 3. Le mentor qui planifie une session déclenche la mise en file des courriels de rappel :
--    la fonction s'exécute désormais avec les droits du système (la file reste invisible au mentor).
ALTER FUNCTION public.enqueue_session_email_events() SECURITY DEFINER SET search_path TO 'public';
