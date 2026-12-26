-- Correctif de sécurité appliqué par Lovable directement en production le 15/12/2026 (drizzle, commit 8fffdda),
-- repris ici pour que test et production aient les mêmes règles : lectures restreintes (cours, événements,
-- mentors, créneaux, paramètres, évaluations, présence, fichiers de ressources et pièces jointes),
-- candidature publique bornée, search_path figé des fonctions de file d'e-mails.
-- Sans effet en production (déjà appliqué). La règle « Members view channel members » n'est pas reprise :
-- la version du dépôt (20261216100000) est plus récente et déjà en place partout.

-- 1. Email queue functions: pin search_path
ALTER FUNCTION public.move_to_dlq(text, text, bigint, jsonb) SET search_path = '';
ALTER FUNCTION public.read_email_batch(text, integer, integer) SET search_path = '';
ALTER FUNCTION public.enqueue_email(text, jsonb) SET search_path = '';
ALTER FUNCTION public.delete_email(text, bigint) SET search_path = '';

-- 2. restore_deleted_record: no dynamic SQL
CREATE OR REPLACE FUNCTION public.restore_deleted_record(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.deleted_records;
BEGIN
  IF NOT public.is_admin_or_coordinator(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO r FROM public.deleted_records WHERE id = _id AND restored_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Élément introuvable ou déjà restauré'; END IF;
  CASE r.table_name
    WHEN 'portfolios' THEN INSERT INTO public.portfolios SELECT * FROM jsonb_populate_record(NULL::public.portfolios, r.data);
    WHEN 'programs' THEN INSERT INTO public.programs SELECT * FROM jsonb_populate_record(NULL::public.programs, r.data);
    WHEN 'projects' THEN INSERT INTO public.projects SELECT * FROM jsonb_populate_record(NULL::public.projects, r.data);
    WHEN 'cohorts' THEN INSERT INTO public.cohorts SELECT * FROM jsonb_populate_record(NULL::public.cohorts, r.data);
    WHEN 'startups' THEN INSERT INTO public.startups SELECT * FROM jsonb_populate_record(NULL::public.startups, r.data);
    WHEN 'milestones' THEN INSERT INTO public.milestones SELECT * FROM jsonb_populate_record(NULL::public.milestones, r.data);
    WHEN 'tasks' THEN INSERT INTO public.tasks SELECT * FROM jsonb_populate_record(NULL::public.tasks, r.data);
    WHEN 'risks' THEN INSERT INTO public.risks SELECT * FROM jsonb_populate_record(NULL::public.risks, r.data);
    WHEN 'resources' THEN INSERT INTO public.resources SELECT * FROM jsonb_populate_record(NULL::public.resources, r.data);
    WHEN 'partners' THEN INSERT INTO public.partners SELECT * FROM jsonb_populate_record(NULL::public.partners, r.data);
    WHEN 'surveys' THEN INSERT INTO public.surveys SELECT * FROM jsonb_populate_record(NULL::public.surveys, r.data);
    WHEN 'mentor_profiles' THEN INSERT INTO public.mentor_profiles SELECT * FROM jsonb_populate_record(NULL::public.mentor_profiles, r.data);
    WHEN 'alumni_records' THEN INSERT INTO public.alumni_records SELECT * FROM jsonb_populate_record(NULL::public.alumni_records, r.data);
    WHEN 'grants' THEN INSERT INTO public.grants SELECT * FROM jsonb_populate_record(NULL::public.grants, r.data);
    WHEN 'events' THEN INSERT INTO public.events SELECT * FROM jsonb_populate_record(NULL::public.events, r.data);
    WHEN 'budgets' THEN INSERT INTO public.budgets SELECT * FROM jsonb_populate_record(NULL::public.budgets, r.data);
    WHEN 'me_measurements' THEN INSERT INTO public.me_measurements SELECT * FROM jsonb_populate_record(NULL::public.me_measurements, r.data);
    ELSE RAISE EXCEPTION 'Table non autorisée';
  END CASE;
  UPDATE public.deleted_records SET restored_at = now() WHERE id = _id;
END $function$;

-- 3. Helpers bound to the signed-in user
CREATE OR REPLACE FUNCTION public.is_channel_member(_channel_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.channel_members cm
                 WHERE cm.channel_id = _channel_id AND cm.user_id = auth.uid())
$$;
REVOKE ALL ON FUNCTION public.is_channel_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_channel_member(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_read_message_attachment(_object_name text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.message_attachments ma
    JOIN public.channel_messages cm ON cm.id = ma.message_id
    JOIN public.channel_members cmb ON cmb.channel_id = cm.channel_id
    WHERE cmb.user_id = auth.uid()
      AND (ma.file_url = _object_name
           OR right(ma.file_url, length('/message-attachments/' || _object_name)) = '/message-attachments/' || _object_name)
  )
$$;
REVOKE ALL ON FUNCTION public.can_read_message_attachment(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_message_attachment(text) TO authenticated, service_role;

-- channel_members policy referenced itself (infinite recursion)
-- 4. Storage read policies bound to the caller
DROP POLICY IF EXISTS "Members read message attachments" ON storage.objects;
CREATE POLICY "Members read message attachments" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'message-attachments' AND (
    owner = (select auth.uid())
    OR (select public.is_admin_or_coordinator((select auth.uid())))
    OR public.can_read_message_attachment(name)
  ));

DROP POLICY IF EXISTS "Allowed users read resource files" ON storage.objects;
CREATE POLICY "Allowed users read resource files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'resources' AND (
    owner = (select auth.uid())
    OR (select public.is_admin_or_coordinator((select auth.uid())))
    OR EXISTS (
      SELECT 1 FROM public.resources r
      WHERE (r.is_public = true OR r.uploaded_by = (select auth.uid()))
        AND (r.file_url = objects.name
             OR right(r.file_url, length('/resources/' || objects.name)) = '/resources/' || objects.name)
    )
  ));

-- 5. Table read policies
DROP POLICY IF EXISTS "Courses viewable by authenticated" ON public.courses;
CREATE POLICY "Courses viewable by authenticated" ON public.courses
  FOR SELECT TO authenticated
  USING (
    (select public.is_admin_or_coordinator((select auth.uid())))
    OR instructor_id = (select auth.uid())
    OR (is_published = true AND (program_id IS NULL OR program_id IN (SELECT public.user_accessible_programs((select auth.uid())))))
    OR EXISTS (SELECT 1 FROM public.course_enrollments ce WHERE ce.course_id = courses.id AND ce.user_id = (select auth.uid()))
  );

DROP POLICY IF EXISTS "Modules viewable by authenticated" ON public.course_modules;
CREATE POLICY "Modules viewable by authenticated" ON public.course_modules
  FOR SELECT TO authenticated
  USING (
    (select public.is_admin_or_coordinator((select auth.uid())))
    OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_modules.course_id)
  );

DROP POLICY IF EXISTS "Events viewable by authenticated" ON public.events;
CREATE POLICY "Events viewable by authenticated" ON public.events
  FOR SELECT TO authenticated
  USING (
    (select public.is_admin_or_coordinator((select auth.uid())))
    OR organizer_id = (select auth.uid())
    OR program_id IS NULL
    OR program_id IN (SELECT public.user_accessible_programs((select auth.uid())))
    OR EXISTS (SELECT 1 FROM public.event_registrations er WHERE er.event_id = events.id AND er.user_id = (select auth.uid()))
  );

DROP POLICY IF EXISTS "Authenticated can read judges" ON public.round_judges;
CREATE POLICY "Authenticated can read judges" ON public.round_judges
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.is_admin_or_coordinator((select auth.uid()))));

DROP POLICY IF EXISTS "Authenticated can read rounds" ON public.application_rounds;
CREATE POLICY "Authenticated can read rounds" ON public.application_rounds
  FOR SELECT TO authenticated
  USING (
    (select public.is_admin_or_coordinator((select auth.uid())))
    OR public.can_access_project((select auth.uid()), project_id)
    OR EXISTS (SELECT 1 FROM public.round_judges rj WHERE rj.round_id = application_rounds.id AND rj.user_id = (select auth.uid()))
    OR EXISTS (SELECT 1 FROM public.applications a WHERE a.current_round_id = application_rounds.id
               AND (a.applicant_id = (select auth.uid()) OR a.evaluator_id = (select auth.uid())))
  );

DROP POLICY IF EXISTS "Authenticated can read criteria" ON public.evaluation_criteria;
CREATE POLICY "Authenticated can read criteria" ON public.evaluation_criteria
  FOR SELECT TO authenticated
  USING (
    (select public.is_admin_or_coordinator((select auth.uid())))
    OR EXISTS (SELECT 1 FROM public.application_rounds r WHERE r.id = evaluation_criteria.round_id)
  );

DROP POLICY IF EXISTS "Authenticated users can view slots" ON public.mentor_availability_slots;
CREATE POLICY "Authenticated users can view slots" ON public.mentor_availability_slots
  FOR SELECT TO authenticated
  USING (
    is_booked = false
    OR mentor_id = (select auth.uid())
    OR booked_by = (select auth.uid())
    OR (select public.is_admin_or_coordinator((select auth.uid())))
  );

DROP POLICY IF EXISTS "Mentor profiles viewable" ON public.mentor_profiles;
CREATE POLICY "Mentor profiles viewable" ON public.mentor_profiles
  FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    OR (select public.can_view_accounting((select auth.uid())))
    OR (select public.has_role((select auth.uid()), 'project_manager'::public.app_role))
    OR EXISTS (SELECT 1 FROM public.mentor_matches mm WHERE mm.mentor_id = mentor_profiles.user_id)
    OR EXISTS (SELECT 1 FROM public.mentor_availability_slots s
               WHERE s.mentor_id = mentor_profiles.user_id AND s.is_booked = false AND s.start_at >= now())
  );

DROP POLICY IF EXISTS "Authenticated can read org settings" ON public.org_settings;
CREATE POLICY "Authenticated can read org settings" ON public.org_settings
  FOR SELECT TO authenticated
  USING (
    (select public.can_view_accounting((select auth.uid())))
    OR (select public.has_role((select auth.uid()), 'project_manager'::public.app_role))
    OR (select public.has_role((select auth.uid()), 'funder'::public.app_role))
    OR EXISTS (SELECT 1 FROM public.hr_employees e WHERE e.user_id = (select auth.uid()))
  );

DROP POLICY IF EXISTS "Template assumptions readable by authenticated" ON public.project_template_assumptions;
CREATE POLICY "Template assumptions readable by authenticated" ON public.project_template_assumptions
  FOR SELECT TO authenticated
  USING (
    (select public.can_view_accounting((select auth.uid())))
    OR (select public.has_role((select auth.uid()), 'project_manager'::public.app_role))
  );

DROP POLICY IF EXISTS "Presence viewable by authenticated" ON public.user_presence;
CREATE POLICY "Presence viewable by authenticated" ON public.user_presence
  FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    OR (select public.is_admin_or_coordinator((select auth.uid())))
    OR EXISTS (SELECT 1 FROM public.channel_members cm
               WHERE cm.user_id = user_presence.user_id AND public.is_channel_member(cm.channel_id))
    OR EXISTS (SELECT 1 FROM public.conversation_participants cp
               WHERE cp.user_id = user_presence.user_id
                 AND public.is_conversation_member((select auth.uid()), cp.conversation_id))
  );

-- 6. Public applications: open submissions, but only as a fresh pending application
DROP POLICY IF EXISTS "Anyone can submit public applications" ON public.public_applications;
CREATE POLICY "Anyone can submit public applications" ON public.public_applications
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL
    AND char_length(full_name) BETWEEN 1 AND 200
    AND char_length(email) <= 255 AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    AND char_length(startup_name) BETWEEN 1 AND 200
    AND char_length(pitch) BETWEEN 1 AND 10000
    AND (motivation IS NULL OR char_length(motivation) <= 10000)
    AND (phone IS NULL OR char_length(phone) <= 40)
    AND (website IS NULL OR char_length(website) <= 300)
    AND (sector IS NULL OR char_length(sector) <= 100)
    AND (stage IS NULL OR char_length(stage) <= 100)
  );