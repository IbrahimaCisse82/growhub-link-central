-- Correctifs trouvés pendant le test visuel d'écriture (décembre 2026).

-- 1. Jalons : la date « Terminé le » se remplit (et se vide) avec le statut.
CREATE OR REPLACE FUNCTION public.tg_milestone_completed_at()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.status = 'completed' AND NEW.completed_at IS NULL THEN
    NEW.completed_at := now();
  ELSIF NEW.status IS DISTINCT FROM 'completed' THEN
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_milestone_completed_at ON public.milestones;
CREATE TRIGGER trg_milestone_completed_at BEFORE INSERT OR UPDATE OF status ON public.milestones
  FOR EACH ROW EXECUTE FUNCTION public.tg_milestone_completed_at();
-- Jalons déjà terminés sans date : date du jour (la table ne garde pas la date de modification).
UPDATE public.milestones SET completed_at = now()
WHERE status = 'completed' AND completed_at IS NULL;

-- 2. Tâches : qui peut modifier une tâche (droit réutilisé par les sous-tâches).
CREATE OR REPLACE FUNCTION public.can_edit_task(_user_id uuid, _task_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tasks t
    WHERE t.id = _task_id
      AND (t.assignee_id = _user_id
           OR public.is_admin_or_coordinator(_user_id)
           OR (t.project_id IS NOT NULL AND public.can_edit_project(_user_id, t.project_id)))
  )
$$;
REVOKE ALL ON FUNCTION public.can_edit_task(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_task(uuid, uuid) TO authenticated;

-- Un coordinateur ou le chef de projet peut faire avancer la tâche d'un membre de l'équipe
-- (avant : seule la personne assignée pouvait la déplacer dans le kanban).
DROP POLICY IF EXISTS "Managers update tasks" ON public.tasks;
CREATE POLICY "Managers update tasks" ON public.tasks FOR UPDATE TO authenticated
  USING (public.is_admin_or_coordinator(auth.uid())
         OR (project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id)))
  WITH CHECK (public.is_admin_or_coordinator(auth.uid())
              OR (project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id)));

-- 3. Sous-tâches : la table n'existait que dans l'ancienne base Lovable (créée hors migrations),
--    l'écran « Ajouter une sous-tâche » échouait donc sans message sur toute nouvelle base.
CREATE TABLE IF NOT EXISTS public.sub_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(trim(title)) > 0),
  is_completed boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sub_tasks_task_id_idx ON public.sub_tasks(task_id, sort_order);
ALTER TABLE public.sub_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sub_tasks_select ON public.sub_tasks;
CREATE POLICY sub_tasks_select ON public.sub_tasks FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = sub_tasks.task_id));  -- RLS des tâches s'applique
DROP POLICY IF EXISTS sub_tasks_write ON public.sub_tasks;
CREATE POLICY sub_tasks_write ON public.sub_tasks FOR ALL TO authenticated
  USING (public.can_edit_task(auth.uid(), task_id))
  WITH CHECK (public.can_edit_task(auth.uid(), task_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sub_tasks TO authenticated;

-- 4. Enquêtes : on ne répond qu'à une enquête active, et toujours en son nom.
DROP POLICY IF EXISTS "Users submit responses" ON public.survey_responses;
CREATE POLICY "Users submit responses" ON public.survey_responses FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = respondent_id
              AND EXISTS (SELECT 1 FROM public.surveys s WHERE s.id = survey_id AND s.is_active));
