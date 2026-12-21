-- Correctifs du parcours de bout en bout multi-profils (supabase/tests/e2e_processus_profils.sql).
-- Idempotent et sans suppression : chaque règle n'est créée que si elle n'existe pas encore.

-- 1. Candidatures -------------------------------------------------------------------
-- L'entrepreneur ne pouvait pas lire sa propre candidature ; l'enregistrement (qui relit la
-- ligne créée) échouait donc : personne ne pouvait candidater depuis l'application.
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'applications' AND policyname = 'Applicants view own applications') THEN
    CREATE POLICY "Applicants view own applications" ON public.applications FOR SELECT TO authenticated
  USING (applicant_id = auth.uid() OR public.is_startup_founder(auth.uid(), startup_id));
  END IF;
END $do$;

-- Le chef de projet suit les candidatures de son projet (module Candidatures de son menu).
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'applications' AND policyname = 'Project managers view project applications') THEN
    CREATE POLICY "Project managers view project applications" ON public.applications FOR SELECT TO authenticated
  USING (project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id));
  END IF;
END $do$;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'applications' AND policyname = 'Project managers advance project applications') THEN
    CREATE POLICY "Project managers advance project applications" ON public.applications FOR UPDATE TO authenticated
  USING (project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id))
  WITH CHECK (project_id IS NOT NULL AND public.can_edit_project(auth.uid(), project_id));
  END IF;
END $do$;

-- 2. Fiche entreprise : cohorte et statut alumni réservés à l'équipe du programme ---------
CREATE OR REPLACE FUNCTION public.tg_guard_startup_program_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_or_coordinator(auth.uid())
     AND (NEW.cohort_id IS DISTINCT FROM OLD.cohort_id
          OR NEW.is_alumni IS DISTINCT FROM OLD.is_alumni
          OR NEW.alumni_date IS DISTINCT FROM OLD.alumni_date
          OR NEW.score IS DISTINCT FROM OLD.score) THEN
    RAISE EXCEPTION 'Cohorte, statut alumni et score sont gérés par l''équipe du programme'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER trg_guard_startup_program_fields BEFORE UPDATE ON public.startups
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_startup_program_fields();

-- 3. Sessions de coaching -------------------------------------------------------------
-- Avant : seuls administrateur et coordinateur écrivaient ; le mentor ne pouvait ni planifier
-- ni clôturer sa session, l'entrepreneur ne pouvait pas la noter.
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'coaching_sessions' AND policyname = 'Mentors schedule sessions with matched startups') THEN
    CREATE POLICY "Mentors schedule sessions with matched startups" ON public.coaching_sessions FOR INSERT TO authenticated
  WITH CHECK (mentor_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.mentor_matches mm
    WHERE mm.startup_id = coaching_sessions.startup_id AND mm.mentor_id = auth.uid()
      AND coalesce(mm.status, 'active') NOT IN ('rejected', 'ended', 'cancelled')));
  END IF;
END $do$;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'coaching_sessions' AND policyname = 'Mentors update own sessions') THEN
    CREATE POLICY "Mentors update own sessions" ON public.coaching_sessions FOR UPDATE TO authenticated
  USING (mentor_id = auth.uid()) WITH CHECK (mentor_id = auth.uid());
  END IF;
END $do$;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'coaching_sessions' AND policyname = 'Founders rate their sessions') THEN
    CREATE POLICY "Founders rate their sessions" ON public.coaching_sessions FOR UPDATE TO authenticated
  USING (public.is_startup_founder(auth.uid(), startup_id))
  WITH CHECK (public.is_startup_founder(auth.uid(), startup_id));
  END IF;
END $do$;

-- Chacun ne modifie que sa part : le mentor le déroulé et le compte rendu, l'entrepreneur la note.
CREATE OR REPLACE FUNCTION public.tg_guard_coaching_session_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR public.is_admin_or_coordinator(uid) THEN RETURN NEW; END IF;
  IF NEW.mentor_id IS DISTINCT FROM OLD.mentor_id OR NEW.startup_id IS DISTINCT FROM OLD.startup_id THEN
    RAISE EXCEPTION 'Le mentor et l''entreprise d''une session ne se changent pas' USING ERRCODE = '42501';
  END IF;
  IF uid = OLD.mentor_id THEN
    IF NEW.rating IS DISTINCT FROM OLD.rating OR NEW.feedback IS DISTINCT FROM OLD.feedback THEN
      RAISE EXCEPTION 'La note de la session appartient à l''entreprise' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.title IS DISTINCT FROM OLD.title OR NEW.description IS DISTINCT FROM OLD.description
        OR NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes
        OR NEW.status IS DISTINCT FROM OLD.status OR NEW.notes IS DISTINCT FROM OLD.notes
        OR NEW.meeting_url IS DISTINCT FROM OLD.meeting_url THEN
    RAISE EXCEPTION 'L''entreprise peut seulement noter la session' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER trg_guard_coaching_session_fields BEFORE UPDATE ON public.coaching_sessions
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_coaching_session_fields();

-- 4. Indicateurs de projet : le chef de projet affecté les définit (avant : propriétaire seul).
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'project_indicators' AND policyname = 'Project managers manage project indicators') THEN
    CREATE POLICY "Project managers manage project indicators" ON public.project_indicators FOR ALL TO authenticated
  USING (public.can_edit_project(auth.uid(), project_id))
  WITH CHECK (public.can_edit_project(auth.uid(), project_id));
  END IF;
END $do$;
