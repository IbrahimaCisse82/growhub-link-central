-- Ressources d'un programme : visibles des membres du programme (chef de projet et bailleur
-- affectés à un projet du programme, entreprises d'une cohorte d'un projet du programme).
-- Avant : seule l'administration voyait une ressource non publique rattachée à un programme.
CREATE OR REPLACE FUNCTION public.is_program_member(_user_id uuid, _program_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _program_id IS NOT NULL AND (
    public.program_visible_via_project(_user_id, _program_id)
    OR _program_id IN (SELECT public.user_accessible_programs(_user_id))
    OR EXISTS (
      SELECT 1 FROM public.startups s
      JOIN public.cohorts c ON c.id = s.cohort_id
      JOIN public.projects p ON p.id = c.project_id
      WHERE s.founder_id = _user_id AND p.program_id = _program_id
    )
  )
$$;

DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'resources' AND policyname = 'Program resources visible to members') THEN
    CREATE POLICY "Program resources visible to members" ON public.resources FOR SELECT TO authenticated
      USING (public.is_program_member(auth.uid(), program_id));
  END IF;
END $do$;
