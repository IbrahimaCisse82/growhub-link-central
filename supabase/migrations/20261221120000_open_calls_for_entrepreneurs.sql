-- Appels à candidatures pour les entrepreneurs connectés : ils ne lisent pas les projets
-- (données internes), seulement la vitrine des appels ouverts et le suivi de leurs candidatures.

CREATE OR REPLACE FUNCTION public.list_open_calls()
RETURNS TABLE (project_id uuid, name text, code text, description text,
               applications_start_date date, applications_end_date date, program_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT p.id, p.name, p.code, p.description, p.applications_start_date, p.applications_end_date, pr.name
  FROM public.projects p
  LEFT JOIN public.programs pr ON pr.id = p.program_id
  WHERE auth.uid() IS NOT NULL
    AND p.applications_open = true
    AND (p.applications_start_date IS NULL OR p.applications_start_date <= current_date)
    AND (p.applications_end_date IS NULL OR p.applications_end_date >= current_date)
  ORDER BY p.applications_end_date NULLS LAST, p.name
$$;
REVOKE ALL ON FUNCTION public.list_open_calls() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.list_open_calls() TO authenticated;

CREATE OR REPLACE FUNCTION public.my_applications()
RETURNS TABLE (id uuid, project_id uuid, project_name text, startup_id uuid, startup_name text,
               status text, submitted_at timestamptz, reviewed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT a.id, a.project_id, p.name, a.startup_id, s.name, a.status::text, a.submitted_at, a.reviewed_at
  FROM public.applications a
  LEFT JOIN public.projects p ON p.id = a.project_id
  LEFT JOIN public.startups s ON s.id = a.startup_id
  WHERE a.applicant_id = auth.uid()
     OR (a.startup_id IS NOT NULL AND public.is_startup_founder(auth.uid(), a.startup_id))
  ORDER BY a.submitted_at DESC
$$;
REVOKE ALL ON FUNCTION public.my_applications() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_applications() TO authenticated;
