-- Funnels, suite 3 : provenance des candidatures, dépôt direct de fichiers, événements pour webhooks (Zapier, Make…).

-- ═══ 1. Provenance (paramètres UTM et site d'origine) ═══
ALTER TABLE public.public_applications ADD COLUMN IF NOT EXISTS source jsonb;
ALTER TABLE public.funnel_events ADD COLUMN IF NOT EXISTS source text CHECK (source IS NULL OR length(source) <= 80);

-- Provenance nettoyée : uniquement des textes courts connus
CREATE OR REPLACE FUNCTION public.funnel_clean_source(_s jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN _s IS NULL OR jsonb_typeof(_s) <> 'object' THEN NULL ELSE nullif(jsonb_strip_nulls(jsonb_build_object(
    'utm_source', left(nullif(btrim(_s->>'utm_source'), ''), 80),
    'utm_medium', left(nullif(btrim(_s->>'utm_medium'), ''), 80),
    'utm_campaign', left(nullif(btrim(_s->>'utm_campaign'), ''), 120),
    'referrer', left(nullif(btrim(_s->>'referrer'), ''), 120))), '{}'::jsonb) END
$$;

-- Libellé de provenance pour les statistiques : utm_source, sinon site d'origine, sinon « direct »
CREATE OR REPLACE FUNCTION public.funnel_source_label(_s jsonb)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT lower(coalesce(nullif(_s->>'utm_source', ''), nullif(_s->>'referrer', ''), 'direct'))
$$;

CREATE OR REPLACE FUNCTION public.submit_public_application(_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE jeton uuid;
BEGIN
  INSERT INTO public.public_applications (funnel_id, full_name, email, phone, startup_name, sector, stage, website, pitch, motivation, answers, source)
  VALUES ((_payload->>'funnel_id')::uuid, _payload->>'full_name', _payload->>'email', nullif(_payload->>'phone',''), _payload->>'startup_name',
          nullif(_payload->>'sector',''), nullif(_payload->>'stage',''), nullif(_payload->>'website',''), nullif(_payload->>'pitch',''),
          nullif(_payload->>'motivation',''), _payload->'answers', public.funnel_clean_source(_payload->'source'))
  RETURNING access_token INTO jeton;
  RETURN jeton;
END $$;
GRANT EXECUTE ON FUNCTION public.submit_public_application(jsonb) TO anon, authenticated;

-- Statistiques : ajout de la répartition par provenance
CREATE OR REPLACE FUNCTION public.funnel_stats(_funnel uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.application_funnels%ROWTYPE; res jsonb;
BEGIN
  SELECT * INTO f FROM public.application_funnels WHERE id = _funnel;
  IF NOT FOUND OR NOT public.can_manage_funnel(auth.uid(), f.project_id) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object(
    'views', (SELECT count(*) FROM public.funnel_events WHERE funnel_id = _funnel AND event = 'view'),
    'starts', (SELECT count(*) FROM public.funnel_events WHERE funnel_id = _funnel AND event = 'start'),
    'submitted', (SELECT count(*) FROM public.public_applications WHERE funnel_id = _funnel),
    'pending', (SELECT count(*) FROM public.public_applications WHERE funnel_id = _funnel AND status = 'pending'),
    'converted', (SELECT count(*) FROM public.applications WHERE funnel_id = _funnel),
    'accepted', (SELECT count(*) FROM public.applications WHERE funnel_id = _funnel AND status = 'accepted'),
    'rejected', (SELECT count(*) FROM public.applications WHERE funnel_id = _funnel AND status = 'rejected')
               + (SELECT count(*) FROM public.public_applications WHERE funnel_id = _funnel AND status = 'rejected'),
    'rounds', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'round_number', r.round_number, 'name', r.name,
                 'count', (SELECT count(*) FROM public.applications a WHERE a.funnel_id = _funnel AND a.current_round_id = r.id AND a.status NOT IN ('rejected')),
                 'evaluations', (SELECT count(*) FROM public.application_evaluations e JOIN public.applications a ON a.id = e.application_id WHERE a.funnel_id = _funnel AND e.round_id = r.id AND e.submitted_at IS NOT NULL))
                 ORDER BY r.round_number)
               FROM public.application_rounds r
               WHERE CASE WHEN EXISTS (SELECT 1 FROM public.application_rounds x WHERE x.project_id = f.project_id)
                          THEN r.project_id = f.project_id ELSE r.project_id IS NULL END), '[]'::jsonb),
    'sources', coalesce((SELECT jsonb_agg(jsonb_build_object('source', s.source, 'views', s.views, 'submitted', s.submitted, 'converted', s.converted, 'accepted', s.accepted) ORDER BY s.submitted DESC, s.views DESC)
      FROM (
        SELECT src AS source,
               sum(v) AS views, sum(sub) AS submitted, sum(conv) AS converted, sum(acc) AS accepted
        FROM (
          SELECT lower(coalesce(fe.source, 'direct')) AS src, 1 AS v, 0 AS sub, 0 AS conv, 0 AS acc FROM public.funnel_events fe WHERE fe.funnel_id = _funnel AND fe.event = 'view'
          UNION ALL
          SELECT public.funnel_source_label(pa.source), 0, 1,
                 CASE WHEN a.id IS NOT NULL THEN 1 ELSE 0 END, CASE WHEN a.status = 'accepted' THEN 1 ELSE 0 END
            FROM public.public_applications pa LEFT JOIN public.applications a ON a.public_application_id = pa.id
           WHERE pa.funnel_id = _funnel
        ) t GROUP BY src
      ) s), '[]'::jsonb)
  ) INTO res;
  RETURN res;
END $$;
REVOKE EXECUTE ON FUNCTION public.funnel_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.funnel_stats(uuid) TO authenticated;

-- ═══ 2. Dépôt direct de fichiers (compartiment privé, 10 Mo, formats bureautiques et images) ═══
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('application-files', 'application-files', false, 10485760, ARRAY[
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Dépôt autorisé : « funnel/<funnel ouvert>/… » (formulaire public) ou « portail/<candidature publique>/… » (complément de tour)
CREATE OR REPLACE FUNCTION public.can_upload_application_file(_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE parts text[] := string_to_array(_name, '/'); cle uuid;
BEGIN
  IF array_length(parts, 1) <> 3 OR parts[3] !~ '^[A-Za-z0-9._-]{1,120}$' THEN RETURN false; END IF;
  BEGIN cle := parts[2]::uuid; EXCEPTION WHEN others THEN RETURN false; END;
  IF parts[1] = 'funnel' THEN RETURN public.is_funnel_open(cle); END IF;
  IF parts[1] = 'portail' THEN
    RETURN EXISTS (SELECT 1 FROM public.public_applications pa JOIN public.applications a ON a.public_application_id = pa.id
                   WHERE pa.id = cle AND a.status NOT IN ('accepted','rejected'));
  END IF;
  RETURN false;
END $$;
GRANT EXECUTE ON FUNCTION public.can_upload_application_file(text) TO anon, authenticated;

-- Lecture : équipe programme, ou évaluateur d'une candidature dont le dossier cite ce fichier
CREATE OR REPLACE FUNCTION public.can_read_application_file(_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin_or_coordinator(auth.uid()) OR public.has_role(auth.uid(), 'staff'::app_role)
      OR EXISTS (SELECT 1 FROM public.applications a
                 WHERE (a.answers::text LIKE '%' || _name || '%'
                        OR EXISTS (SELECT 1 FROM public.application_round_submissions s WHERE s.application_id = a.id AND s.answers::text LIKE '%' || _name || '%'))
                   AND public.can_evaluate_application(auth.uid(), a.id))
$$;
REVOKE EXECUTE ON FUNCTION public.can_read_application_file(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_application_file(text) TO authenticated;

DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='application_files_upload') THEN
    CREATE POLICY application_files_upload ON storage.objects FOR INSERT TO anon, authenticated
      WITH CHECK (bucket_id = 'application-files' AND public.can_upload_application_file(name));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='application_files_read') THEN
    CREATE POLICY application_files_read ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'application-files' AND public.can_read_application_file(name));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='application_files_admin_delete') THEN
    CREATE POLICY application_files_admin_delete ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'application-files' AND public.is_admin_or_coordinator(auth.uid()));
  END IF;
END $do$;

-- L'espace candidat connaît sa clé de dépôt (identifiant de la candidature publique, jamais le jeton)
CREATE OR REPLACE FUNCTION public.get_candidate_portal(_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE pa public.public_applications%ROWTYPE; a public.applications%ROWTYPE; f record; r public.application_rounds%ROWTYPE; i public.application_interviews%ROWTYPE; deja boolean; tours jsonb;
BEGIN
  SELECT * INTO pa FROM public.public_applications WHERE access_token = _token;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT f2.title, p.name AS project_name INTO f FROM public.application_funnels f2 JOIN public.projects p ON p.id = f2.project_id WHERE f2.id = pa.funnel_id;
  SELECT * INTO a FROM public.applications WHERE public_application_id = pa.id ORDER BY created_at DESC LIMIT 1;
  IF a.id IS NOT NULL THEN
    SELECT * INTO r FROM public.application_rounds WHERE id = a.current_round_id;
    SELECT EXISTS (SELECT 1 FROM public.application_round_submissions WHERE application_id = a.id AND round_id = a.current_round_id) INTO deja;
    SELECT * INTO i FROM public.application_interviews
     WHERE application_id = a.id AND status = 'scheduled' AND scheduled_at > now() - interval '1 day' ORDER BY scheduled_at LIMIT 1;
    SELECT coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'round_number', x.round_number) ORDER BY x.round_number), '[]'::jsonb) INTO tours
      FROM public.application_rounds x
     WHERE x.is_active AND CASE WHEN EXISTS (SELECT 1 FROM public.application_rounds y WHERE y.project_id = a.project_id)
                                THEN x.project_id = a.project_id ELSE x.project_id IS NULL END;
  END IF;
  RETURN jsonb_build_object(
    'upload_key', pa.id,
    'startup_name', pa.startup_name, 'full_name', pa.full_name, 'submitted_at', pa.created_at,
    'funnel_title', f.title, 'project_name', f.project_name,
    'stage', CASE WHEN a.id IS NULL THEN (CASE pa.status WHEN 'rejected' THEN 'rejected' ELSE 'received' END)
                  WHEN a.status = 'accepted' THEN 'accepted' WHEN a.status = 'rejected' THEN 'rejected' ELSE 'in_review' END,
    'rounds', coalesce(tours, '[]'::jsonb),
    'current_round', CASE WHEN r.id IS NULL OR a.status IN ('accepted','rejected') THEN NULL ELSE jsonb_build_object('name', r.name, 'round_number', r.round_number, 'type', r.round_type) END,
    'extra_form', CASE WHEN r.extra_form IS NOT NULL AND NOT coalesce(deja, false) AND a.status NOT IN ('accepted','rejected')
                       AND jsonb_array_length(coalesce(r.extra_form->'sections', '[]'::jsonb)) > 0 THEN r.extra_form ELSE NULL END,
    'extra_form_done', coalesce(deja, false),
    'interview', CASE WHEN i.scheduled_at IS NULL THEN NULL ELSE jsonb_build_object('scheduled_at', i.scheduled_at, 'duration_minutes', i.duration_minutes, 'location', i.location, 'meeting_url', i.meeting_url) END
  );
END $$;
GRANT EXECUTE ON FUNCTION public.get_candidate_portal(uuid) TO anon, authenticated;

-- ═══ 3. Événements métier des funnels (envoyés aux webhooks configurés) ═══
CREATE OR REPLACE FUNCTION public.tg_funnel_domain_events()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; ftitre text; tour text;
BEGIN
  IF TG_TABLE_NAME = 'public_applications' THEN
    IF NEW.funnel_id IS NULL THEN RETURN NEW; END IF;
    SELECT title INTO ftitre FROM public.application_funnels WHERE id = NEW.funnel_id;
    PERFORM public.emit_domain_event('application.submitted', 'public_application', NEW.id, jsonb_build_object(
      'funnel', ftitre, 'startup', NEW.startup_name, 'contact', NEW.full_name, 'email', NEW.email, 'phone', NEW.phone,
      'sector', NEW.sector, 'stage', NEW.stage, 'source', public.funnel_source_label(NEW.source), 'submitted_at', NEW.created_at));
  ELSIF TG_TABLE_NAME = 'applications' THEN
    IF NEW.funnel_id IS NULL THEN RETURN NEW; END IF;
    SELECT name, email, contact_person INTO s FROM public.startups WHERE id = NEW.startup_id;
    SELECT title INTO ftitre FROM public.application_funnels WHERE id = NEW.funnel_id;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      PERFORM public.emit_domain_event('application.status_changed', 'application', NEW.id, jsonb_build_object(
        'funnel', ftitre, 'startup', s.name, 'contact', s.contact_person, 'email', s.email, 'from', OLD.status, 'to', NEW.status));
    END IF;
    IF NEW.current_round_id IS DISTINCT FROM OLD.current_round_id AND NEW.current_round_id IS NOT NULL THEN
      SELECT name INTO tour FROM public.application_rounds WHERE id = NEW.current_round_id;
      PERFORM public.emit_domain_event('application.round_changed', 'application', NEW.id, jsonb_build_object(
        'funnel', ftitre, 'startup', s.name, 'contact', s.contact_person, 'email', s.email, 'round', tour));
    END IF;
  ELSIF TG_TABLE_NAME = 'application_interviews' THEN
    SELECT st.name, st.email, st.contact_person, f2.title AS funnel INTO s
      FROM public.applications a JOIN public.startups st ON st.id = a.startup_id LEFT JOIN public.application_funnels f2 ON f2.id = a.funnel_id
     WHERE a.id = NEW.application_id;
    IF TG_OP = 'INSERT' OR NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at OR NEW.status IS DISTINCT FROM OLD.status THEN
      PERFORM public.emit_domain_event(CASE WHEN NEW.status = 'cancelled' THEN 'interview.cancelled' ELSE 'interview.scheduled' END, 'application_interview', NEW.id, jsonb_build_object(
        'funnel', s.funnel, 'startup', s.name, 'contact', s.contact_person, 'email', s.email,
        'scheduled_at', NEW.scheduled_at, 'duration_minutes', NEW.duration_minutes, 'location', NEW.location, 'meeting_url', NEW.meeting_url));
    END IF;
  END IF;
  RETURN NEW;
END $$;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.public_applications'::regclass AND tgname='trg_funnel_domain_events') THEN
    CREATE TRIGGER trg_funnel_domain_events AFTER INSERT ON public.public_applications FOR EACH ROW EXECUTE FUNCTION public.tg_funnel_domain_events();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.applications'::regclass AND tgname='trg_funnel_domain_events') THEN
    CREATE TRIGGER trg_funnel_domain_events AFTER UPDATE OF status, current_round_id ON public.applications FOR EACH ROW EXECUTE FUNCTION public.tg_funnel_domain_events();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.application_interviews'::regclass AND tgname='trg_funnel_domain_events') THEN
    CREATE TRIGGER trg_funnel_domain_events AFTER INSERT OR UPDATE ON public.application_interviews FOR EACH ROW EXECUTE FUNCTION public.tg_funnel_domain_events();
  END IF;
END $do$;

-- Les webhooks créés avec les anciens noms d'événements (qui ne correspondaient à aucun événement émis) sont réalignés
UPDATE public.webhook_configs SET event_type = CASE event_type
  WHEN 'application_submitted' THEN 'application.submitted'
  WHEN 'application_status_changed' THEN 'application.status_changed'
  WHEN 'milestone_completed' THEN 'milestone.completed'
  ELSE event_type END
WHERE event_type IN ('application_submitted', 'application_status_changed', 'milestone_completed');
