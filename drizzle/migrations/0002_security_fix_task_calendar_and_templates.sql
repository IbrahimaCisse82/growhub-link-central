-- Agenda : les tâches d'un projet disparaissent quand l'accès au projet est retiré
DO $do$
DECLARE d text; neuf text;
BEGIN
  d := pg_get_functiondef('public.calendar_items_for_user(uuid)'::regprocedure);
  neuf := replace(d, 'WHERE t.assignee_id = u AND t.due_date BETWEEN debut AND fin',
    'WHERE t.assignee_id = u AND (t.project_id IS NULL OR public.can_access_project(u, t.project_id)) AND t.due_date BETWEEN debut AND fin');
  IF neuf = d THEN RAISE EXCEPTION 'Filtre des tâches introuvable'; END IF;
  EXECUTE neuf;
END $do$;

-- Modèles d'e-mails : la suspension s'applique aussi
DROP POLICY "Team reads email templates" ON public.email_templates;
CREATE POLICY "Team reads email templates" ON public.email_templates FOR SELECT TO authenticated USING (
  (select public.has_role((select auth.uid()), 'super_admin'))
  OR (select public.has_role((select auth.uid()), 'coordinator'))
  OR (select public.has_role((select auth.uid()), 'staff'))
  OR (select public.has_role((select auth.uid()), 'project_manager'))
  OR (select public.has_role((select auth.uid()), 'mentor'))
  OR (select public.has_role((select auth.uid()), 'consultant_coach'))
);