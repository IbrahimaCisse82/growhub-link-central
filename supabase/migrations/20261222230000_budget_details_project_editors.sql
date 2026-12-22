-- Budget prévisionnel détaillé : le chef de projet (éditeur du projet) l'enregistre comme les lignes
-- budgétaires ; auparavant réservé à l'admin/coordinateur, ce qui bloquait l'étape Budget de l'assistant.
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='project_budget_details' AND policyname='Project editors manage budget details') THEN
    CREATE POLICY "Project editors manage budget details" ON public.project_budget_details FOR ALL TO authenticated
      USING (public.can_edit_project(auth.uid(), project_id))
      WITH CHECK (public.can_edit_project(auth.uid(), project_id));
  END IF;
END $do$;
