-- Campagne profil × module : écarts entre les règles et les rôles. Aucune suppression.

-- 1. Indicateurs d'impact : écriture réservée à ceux qui pilotent le projet (avant : tout
--    lecteur du projet, bailleur compris).
ALTER POLICY "Scoped write impact_indicators" ON public.impact_indicators
  WITH CHECK (public.is_admin_or_coordinator(auth.uid())
              OR (project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id)));
ALTER POLICY "Scoped update impact_indicators" ON public.impact_indicators
  USING (public.is_admin_or_coordinator(auth.uid())
         OR (project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id)));

-- 2. Documents de subvention : seuls ceux qui gèrent la subvention en déposent (avant :
--    n'importe quel compte, sur n'importe quelle subvention).
ALTER POLICY "Users insert own documents" ON public.grant_documents
  WITH CHECK (auth.uid() = uploaded_by AND public.can_edit_grant(auth.uid(), grant_id));

-- 3. Le chef de projet affecté gère les lignes budgétaires et la théorie du changement
--    de son projet (avant : le seul créateur du projet).
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'project_budget_lines' AND policyname = 'Project managers manage budget lines') THEN
    CREATE POLICY "Project managers manage budget lines" ON public.project_budget_lines FOR ALL TO authenticated
      USING (public.can_edit_project(auth.uid(), project_id))
      WITH CHECK (public.can_edit_project(auth.uid(), project_id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'theory_of_change' AND policyname = 'Project managers manage theory of change') THEN
    CREATE POLICY "Project managers manage theory of change" ON public.theory_of_change FOR ALL TO authenticated
      USING (public.can_edit_project(auth.uid(), project_id))
      WITH CHECK (public.can_edit_project(auth.uid(), project_id));
  END IF;
  -- 4. Le chef de projet crée des tâches pour son équipe sur son projet (avant : seulement
  --    des tâches qui lui étaient assignées).
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tasks' AND policyname = 'Project managers create project tasks') THEN
    CREATE POLICY "Project managers create project tasks" ON public.tasks FOR INSERT TO authenticated
      WITH CHECK (project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id));
  END IF;
END $do$;
