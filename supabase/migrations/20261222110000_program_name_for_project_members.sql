-- Le bailleur ou le chef de projet affecté à un projet voit le nom de son programme
-- (avant : colonne « Programme » vide pour eux). Lecture seule, programme du projet uniquement.
CREATE OR REPLACE FUNCTION public.program_visible_via_project(_user_id uuid, _program_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.program_id = _program_id
      AND p.id IN (SELECT public.user_accessible_projects(_user_id))
  )
$$;

DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'programs' AND policyname = 'Programs visible to project members') THEN
    CREATE POLICY "Programs visible to project members" ON public.programs FOR SELECT TO authenticated
      USING (public.program_visible_via_project(auth.uid(), id));
  END IF;
END $do$;
