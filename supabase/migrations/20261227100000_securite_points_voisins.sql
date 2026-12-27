-- Points signalés par l'analyse Lovable du 26/12/2026, hors de la sélection corrigée.

-- 1. Seul un Super Admin peut inviter (ou transformer une invitation en) Super Admin.
--    Contrôle sur l'auteur de l'invitation, que l'appel vienne de l'écran ou de la fonction serveur invite-user.
CREATE OR REPLACE FUNCTION public.tg_guard_invitation_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE auteur uuid := coalesce(auth.uid(), NEW.invited_by);
BEGIN
  IF NEW.role = 'super_admin' AND (TG_OP = 'INSERT' OR OLD.role IS DISTINCT FROM NEW.role) THEN
    IF auteur IS NULL OR NOT private.has_role(auteur, 'super_admin') THEN
      RAISE EXCEPTION 'Seul un Super Admin peut inviter un Super Admin' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_00_guard_invitation_role ON public.invitations;
CREATE TRIGGER trg_00_guard_invitation_role BEFORE INSERT OR UPDATE ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_invitation_role();

-- 2. Congés : l'équipe RH (staff) traite les demandes des autres, jamais la sienne.
--    Pour sa propre demande : brouillon, en attente ou annulation seulement, sans validation.
CREATE OR REPLACE FUNCTION public.tg_guard_leave_request()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE mine boolean;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.is_admin_or_coordinator(auth.uid()) THEN
    RETURN NEW;
  END IF;
  mine := EXISTS (SELECT 1 FROM public.hr_employees e WHERE e.id = NEW.employee_id AND e.user_id = auth.uid());
  IF TG_OP = 'UPDATE' THEN
    mine := mine OR EXISTS (SELECT 1 FROM public.hr_employees e WHERE e.id = OLD.employee_id AND e.user_id = auth.uid());
  END IF;
  IF NOT mine THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('draft', 'pending') THEN
      RAISE EXCEPTION 'Une demande de congé commence en brouillon ou en attente' USING ERRCODE = '42501';
    END IF;
    NEW.approved_by := NULL; NEW.approved_at := NULL; NEW.rejection_reason := NULL;
  ELSIF (NEW.status IS DISTINCT FROM OLD.status AND NEW.status NOT IN ('draft', 'pending', 'cancelled'))
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR (OLD.status NOT IN ('draft', 'pending') AND (NEW.start_date, NEW.end_date, NEW.days_count, NEW.leave_type)
         IS DISTINCT FROM (OLD.start_date, OLD.end_date, OLD.days_count, OLD.leave_type)) THEN
    RAISE EXCEPTION 'Vous ne pouvez pas valider votre propre demande de congé' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_00_guard_leave_request ON public.hr_leave_requests;
CREATE TRIGGER trg_00_guard_leave_request BEFORE INSERT OR UPDATE ON public.hr_leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_leave_request();

-- 3. Avances et prêts : une avance enregistrée est accordée. L'équipe RH ne peut ni s'en accorder une,
--    ni modifier ou supprimer la sienne, ni toucher à ses échéances.
CREATE OR REPLACE FUNCTION public.tg_guard_own_advance()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE emp uuid; emp_old uuid;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.is_admin_or_coordinator(auth.uid()) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_TABLE_NAME = 'hr_advances' THEN
    IF TG_OP <> 'DELETE' THEN emp := NEW.employee_id; END IF;
    IF TG_OP <> 'INSERT' THEN emp_old := OLD.employee_id; END IF;
  ELSE
    IF TG_OP <> 'DELETE' THEN SELECT a.employee_id INTO emp FROM public.hr_advances a WHERE a.id = NEW.advance_id; END IF;
    IF TG_OP <> 'INSERT' THEN SELECT a.employee_id INTO emp_old FROM public.hr_advances a WHERE a.id = OLD.advance_id; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.hr_employees e WHERE e.id IN (emp, emp_old) AND e.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Vous ne pouvez pas accorder ni modifier votre propre avance' USING ERRCODE = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS trg_00_guard_own_advance ON public.hr_advances;
CREATE TRIGGER trg_00_guard_own_advance BEFORE INSERT OR UPDATE OR DELETE ON public.hr_advances
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_own_advance();
DO $i$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'hr_advance_installments' AND column_name = 'advance_id') THEN
    DROP TRIGGER IF EXISTS trg_00_guard_own_advance ON public.hr_advance_installments;
    CREATE TRIGGER trg_00_guard_own_advance BEFORE INSERT OR UPDATE OR DELETE ON public.hr_advance_installments
      FOR EACH ROW EXECUTE FUNCTION public.tg_guard_own_advance();
  END IF;
END $i$;

-- 4. Tâches planifiées quotidiennes (relances CRM/factures, rappels RH, jalons) et webhooks :
--    elles appelaient les fonctions avec la clé publique, que les fonctions refusent.
--    Elles passent au secret du coffre (en-tête x-cron-secret), comme les e-mails candidats.
CREATE OR REPLACE FUNCTION public.setup_daily_jobs_cron(_functions_url text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE entete text; t record; horaire text; n int := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin_or_coordinator(auth.uid()) THEN RAISE EXCEPTION 'Réservé à l''administration'; END IF;
  IF to_regnamespace('cron') IS NULL OR to_regnamespace('net') IS NULL THEN RETURN 'pg_cron ou pg_net absent'; END IF;
  IF EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'application_email_cron_secret') THEN
    entete := 'jsonb_build_object(''Content-Type'',''application/json'',''x-cron-secret'',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name=''application_email_cron_secret''))';
  ELSE
    RETURN 'Secret application_email_cron_secret absent du coffre';
  END IF;
  FOR t IN SELECT * FROM (VALUES ('crm-daily-job', '0 6 * * *'), ('hr-daily-reminders', '0 7 * * *'), ('milestone-reminders', '30 7 * * *')) v(nom, defaut) LOOP
    SELECT schedule INTO horaire FROM cron.job WHERE jobname = t.nom LIMIT 1;
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = t.nom;
    PERFORM cron.schedule(t.nom, coalesce(horaire, t.defaut), format(
      $c$SELECT net.http_post(url := %L, headers := %s, body := '{}'::jsonb)$c$,
      rtrim(_functions_url, '/') || '/' || t.nom, entete));
    n := n + 1;
  END LOOP;
  -- Ancienne tâche des webhooks (clé publique) : remplacée par setup_domain_webhooks_cron
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'dispatch-domain-webhooks-5min';
  RETURN n || ' tâches quotidiennes passées au secret du coffre';
END $$;
REVOKE EXECUTE ON FUNCTION public.setup_daily_jobs_cron(text) FROM PUBLIC, anon, authenticated;
