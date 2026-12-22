-- Funnels de candidature (alignement AcceleratorApp) :
-- un funnel par appel (projet), formulaire dynamique à sections et logique conditionnelle,
-- règles de recandidature, évaluateurs par tour, visibilité des évaluations entre pairs,
-- mesure des abandons (vues → démarrages → soumissions → tours → décision),
-- e-mails de transition mis en file (envoi manuel par un coordinateur, destinataires lus en base).

-- 1. Funnels
CREATE TABLE IF NOT EXISTS public.application_funnels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  description text,
  thesis text,
  form_schema jsonb NOT NULL DEFAULT '{"sections":[]}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','closed')),
  opens_at timestamptz,
  closes_at timestamptz,
  allow_reapply boolean NOT NULL DEFAULT false,
  reapply_after_days integer CHECK (reapply_after_days IS NULL OR reapply_after_days BETWEEN 1 AND 3650),
  notifications_enabled boolean NOT NULL DEFAULT false,
  messages jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid DEFAULT auth.uid(),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (closes_at IS NULL OR opens_at IS NULL OR closes_at > opens_at)
);
CREATE INDEX IF NOT EXISTS idx_application_funnels_project ON public.application_funnels(project_id);

-- 2. Réponses portées par les candidatures
ALTER TABLE public.public_applications
  ADD COLUMN IF NOT EXISTS funnel_id uuid REFERENCES public.application_funnels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS answers jsonb;
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS funnel_id uuid REFERENCES public.application_funnels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS answers jsonb;
CREATE INDEX IF NOT EXISTS idx_public_applications_funnel ON public.public_applications(funnel_id, lower(email));
CREATE INDEX IF NOT EXISTS idx_applications_funnel ON public.applications(funnel_id);

-- 3. Tours : visibilité entre évaluateurs, seuil, consignes
ALTER TABLE public.application_rounds
  ADD COLUMN IF NOT EXISTS peer_visibility boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pass_threshold numeric,
  ADD COLUMN IF NOT EXISTS instructions text;

-- 4. Évaluateurs attribués par tour
CREATE TABLE IF NOT EXISTS public.application_round_evaluators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES public.application_rounds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (round_id, user_id)
);

-- 5. Événements de funnel (mesure des abandons) — insertion anonyme limitée
CREATE TABLE IF NOT EXISTS public.funnel_events (
  id bigserial PRIMARY KEY,
  funnel_id uuid NOT NULL REFERENCES public.application_funnels(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('view','start','submit')),
  session_id text NOT NULL CHECK (length(session_id) BETWEEN 8 AND 64),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (funnel_id, event, session_id)
);

-- 6. File des e-mails de candidature (envoyés par dispatch-application-emails, déclenché manuellement)
CREATE TABLE IF NOT EXISTS public.application_email_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funnel_id uuid REFERENCES public.application_funnels(id) ON DELETE CASCADE,
  application_id uuid,
  public_application_id uuid,
  kind text NOT NULL,
  recipient_email text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  sent_at timestamptz,
  error text,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_application_email_jobs_status ON public.application_email_jobs(status, created_at);

-- ═══ Fonctions d'accès ═══
CREATE OR REPLACE FUNCTION public.can_manage_funnel(_user uuid, _project uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin_or_coordinator(_user) OR public.can_edit_project(_user, _project)
$$;

CREATE OR REPLACE FUNCTION public.is_round_evaluator(_user uuid, _round uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _round IS NOT NULL AND EXISTS (SELECT 1 FROM public.application_round_evaluators WHERE round_id = _round AND user_id = _user)
$$;

-- Un évaluateur attribué au tour courant d'une candidature peut l'évaluer
CREATE OR REPLACE FUNCTION public.can_evaluate_application(_user_id uuid, _application_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT public.is_admin_or_coordinator(_user_id)
      OR public.has_role(_user_id, 'evaluator')
      OR EXISTS (SELECT 1 FROM public.applications a
                 WHERE a.id = _application_id
                   AND (a.evaluator_id = _user_id
                        OR (a.project_id IS NOT NULL AND public.can_edit_project(_user_id, a.project_id))
                        OR public.is_round_evaluator(_user_id, a.current_round_id)))
$function$;

-- Lecture des évaluations des pairs : seulement si le tour l'autorise et que l'on est évaluateur de ce tour
CREATE OR REPLACE FUNCTION public.can_view_peer_evaluation(_user uuid, _round uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.application_rounds r WHERE r.id = _round AND r.peer_visibility)
     AND public.is_round_evaluator(_user, _round)
$$;

-- Funnel publié et ouvert (utilisable par le formulaire anonyme, sans lire la table)
CREATE OR REPLACE FUNCTION public.is_funnel_open(_funnel uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.application_funnels f WHERE f.id = _funnel AND f.status = 'published'
                 AND (f.opens_at IS NULL OR f.opens_at <= now()) AND (f.closes_at IS NULL OR f.closes_at > now()))
$$;
GRANT EXECUTE ON FUNCTION public.is_funnel_open(uuid) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.can_manage_funnel(uuid, uuid), public.is_round_evaluator(uuid, uuid), public.can_view_peer_evaluation(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_funnel(uuid, uuid), public.is_round_evaluator(uuid, uuid), public.can_view_peer_evaluation(uuid, uuid) TO authenticated;

-- ═══ RLS ═══
ALTER TABLE public.application_funnels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_round_evaluators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_email_jobs ENABLE ROW LEVEL SECURITY;

DO $do$ BEGIN
  -- Funnels : équipe programme et chef du projet ; aucune lecture anonyme (fonction get_public_funnel)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_funnels' AND policyname='funnel_read') THEN
    CREATE POLICY funnel_read ON public.application_funnels FOR SELECT TO authenticated USING (public.can_manage_funnel(auth.uid(), project_id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_funnels' AND policyname='funnel_write') THEN
    CREATE POLICY funnel_write ON public.application_funnels FOR ALL TO authenticated
      USING (public.can_manage_funnel(auth.uid(), project_id)) WITH CHECK (public.can_manage_funnel(auth.uid(), project_id));
  END IF;
  -- Évaluateurs de tour
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_round_evaluators' AND policyname='round_evaluators_manage') THEN
    CREATE POLICY round_evaluators_manage ON public.application_round_evaluators FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.application_rounds r WHERE r.id = round_id AND (public.is_admin_or_coordinator(auth.uid()) OR (r.project_id IS NOT NULL AND public.can_edit_project(auth.uid(), r.project_id)))))
      WITH CHECK (EXISTS (SELECT 1 FROM public.application_rounds r WHERE r.id = round_id AND (public.is_admin_or_coordinator(auth.uid()) OR (r.project_id IS NOT NULL AND public.can_edit_project(auth.uid(), r.project_id)))));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_round_evaluators' AND policyname='round_evaluators_self') THEN
    CREATE POLICY round_evaluators_self ON public.application_round_evaluators FOR SELECT TO authenticated USING (user_id = auth.uid());
  END IF;
  -- Candidatures : l'évaluateur attribué au tour courant les voit
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='applications' AND policyname='Round evaluators view current round') THEN
    CREATE POLICY "Round evaluators view current round" ON public.applications FOR SELECT TO authenticated USING (public.is_round_evaluator(auth.uid(), current_round_id));
  END IF;
  -- Évaluations des pairs (si le tour l'autorise)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_evaluations' AND policyname='Peers read when round allows') THEN
    CREATE POLICY "Peers read when round allows" ON public.application_evaluations FOR SELECT TO authenticated USING (public.can_view_peer_evaluation(auth.uid(), round_id));
  END IF;
  -- Chef de projet : évaluations des candidatures de son projet
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_evaluations' AND policyname='Project managers read project evaluations') THEN
    CREATE POLICY "Project managers read project evaluations" ON public.application_evaluations FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.applications a WHERE a.id = application_id AND a.project_id IS NOT NULL AND public.can_edit_project(auth.uid(), a.project_id)));
  END IF;
  -- Événements : insertion anonyme sur un funnel publié ; lecture équipe
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='funnel_events' AND policyname='funnel_events_insert') THEN
    CREATE POLICY funnel_events_insert ON public.funnel_events FOR INSERT TO anon, authenticated
      WITH CHECK (public.is_funnel_open(funnel_id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='funnel_events' AND policyname='funnel_events_read') THEN
    CREATE POLICY funnel_events_read ON public.funnel_events FOR SELECT TO authenticated
      USING (EXISTS (SELECT 1 FROM public.application_funnels f WHERE f.id = funnel_id AND public.can_manage_funnel(auth.uid(), f.project_id)));
  END IF;
  -- File d'e-mails : équipe programme uniquement (lecture, annulation)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_email_jobs' AND policyname='email_jobs_team') THEN
    CREATE POLICY email_jobs_team ON public.application_email_jobs FOR SELECT TO authenticated USING (public.is_admin_or_coordinator(auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_email_jobs' AND policyname='email_jobs_cancel') THEN
    CREATE POLICY email_jobs_cancel ON public.application_email_jobs FOR UPDATE TO authenticated
      USING (public.is_admin_or_coordinator(auth.uid()) AND status = 'queued') WITH CHECK (status IN ('queued','cancelled'));
  END IF;
END $do$;

GRANT INSERT ON public.funnel_events TO anon;
GRANT USAGE, SELECT ON SEQUENCE public.funnel_events_id_seq TO anon, authenticated;

-- Déclencheurs standards
DO $do$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['application_funnels','application_round_evaluators','application_email_jobs'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid=format('public.%I', t)::regclass AND tgname='trg_set_is_demo') THEN
      EXECUTE format('CREATE TRIGGER trg_set_is_demo BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_is_demo_flag()', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='demo_isolation_update') THEN
      EXECUTE format('CREATE POLICY demo_isolation_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING ((public.is_demo_user(auth.uid()) AND is_demo) OR (NOT public.is_demo_user(auth.uid()) AND NOT is_demo))', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='demo_isolation_delete') THEN
      EXECUTE format('CREATE POLICY demo_isolation_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING ((public.is_demo_user(auth.uid()) AND is_demo) OR (NOT public.is_demo_user(auth.uid()) AND NOT is_demo))', t);
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.application_funnels'::regclass AND tgname='trg_updated_at') THEN
    CREATE TRIGGER trg_updated_at BEFORE UPDATE ON public.application_funnels FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.application_funnels'::regclass AND tgname='trg_audit') THEN
    CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.application_funnels FOR EACH ROW EXECUTE FUNCTION public.log_activity();
  END IF;
END $do$;

-- ═══ Lecture publique d'un funnel (champs sûrs uniquement) ═══
CREATE OR REPLACE FUNCTION public.get_public_funnel(_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'id', f.id, 'slug', f.slug, 'title', f.title, 'description', f.description,
    'form_schema', f.form_schema, 'opens_at', f.opens_at, 'closes_at', f.closes_at,
    'project_name', p.name,
    'is_open', (f.status = 'published' AND (f.opens_at IS NULL OR f.opens_at <= now()) AND (f.closes_at IS NULL OR f.closes_at > now()))
  )
  FROM public.application_funnels f JOIN public.projects p ON p.id = f.project_id
  WHERE f.slug = lower(_slug) AND f.status IN ('published','closed')
$$;
GRANT EXECUTE ON FUNCTION public.get_public_funnel(text) TO anon, authenticated;

-- ═══ Contrôles à la soumission publique : funnel ouvert, recandidature, taille ═══
CREATE OR REPLACE FUNCTION public.tg_public_application_funnel()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.application_funnels%ROWTYPE; derniere timestamptz;
BEGIN
  IF NEW.funnel_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO f FROM public.application_funnels WHERE id = NEW.funnel_id;
  IF NOT FOUND OR f.status <> 'published' OR (f.opens_at IS NOT NULL AND f.opens_at > now()) OR (f.closes_at IS NOT NULL AND f.closes_at <= now()) THEN
    RAISE EXCEPTION 'Cet appel à candidatures n''est pas ouvert' USING ERRCODE = '42501';
  END IF;
  IF NEW.answers IS NOT NULL AND (jsonb_typeof(NEW.answers) <> 'object' OR pg_column_size(NEW.answers) > 200000) THEN
    RAISE EXCEPTION 'Réponses invalides' USING ERRCODE = '22023';
  END IF;
  SELECT max(created_at) INTO derniere FROM public.public_applications
   WHERE funnel_id = NEW.funnel_id AND lower(email) = lower(NEW.email) AND status <> 'rejected_duplicate';
  IF derniere IS NOT NULL THEN
    IF NOT f.allow_reapply THEN
      RAISE EXCEPTION 'Une candidature a déjà été déposée avec cette adresse e-mail pour cet appel' USING ERRCODE = '23505';
    ELSIF f.reapply_after_days IS NOT NULL AND derniere > now() - make_interval(days => f.reapply_after_days) THEN
      RAISE EXCEPTION 'Vous pourrez candidater de nouveau à partir du %', to_char(derniere + make_interval(days => f.reapply_after_days), 'DD/MM/YYYY') USING ERRCODE = '23505';
    END IF;
  END IF;
  -- Le funnel fixe l'appel : le navigateur ne choisit pas le projet
  NEW.project_id := f.project_id;
  NEW.status := 'pending';
  RETURN NEW;
END $$;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.public_applications'::regclass AND tgname='trg_public_application_funnel') THEN
    CREATE TRIGGER trg_public_application_funnel BEFORE INSERT ON public.public_applications FOR EACH ROW EXECUTE FUNCTION public.tg_public_application_funnel();
  END IF;
END $do$;

-- ═══ Reprise : la candidature interne garde le funnel, les réponses et entre au premier tour actif ═══
CREATE OR REPLACE FUNCTION public.convert_public_application(_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  pa public.public_applications%ROWTYPE;
  sid uuid;
  aid uuid;
  premier uuid;
BEGIN
  IF NOT public.is_admin_or_coordinator(auth.uid()) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs et coordinateurs' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO pa FROM public.public_applications WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidature introuvable'; END IF;
  IF pa.status IN ('converted', 'rejected') THEN
    RAISE EXCEPTION 'Candidature déjà traitée (%)', pa.status;
  END IF;

  INSERT INTO public.startups (name, description, sector, stage, website, contact_person, email, phone)
  VALUES (pa.startup_name, pa.pitch, pa.sector, pa.stage, pa.website, pa.full_name, pa.email, pa.phone)
  RETURNING id INTO sid;

  IF pa.project_id IS NOT NULL THEN
    SELECT id INTO premier FROM public.application_rounds
     WHERE project_id = pa.project_id AND is_active ORDER BY round_number LIMIT 1;
  END IF;
  -- Sans tour propre à l'appel : premier tour actif commun (tours sans projet)
  IF premier IS NULL THEN
    SELECT id INTO premier FROM public.application_rounds
     WHERE project_id IS NULL AND is_active ORDER BY round_number LIMIT 1;
  END IF;

  INSERT INTO public.applications (startup_id, program_id, project_id, applicant_id, status, motivation, submitted_at, funnel_id, answers, current_round_id)
  VALUES (sid, pa.program_id, pa.project_id, auth.uid(), 'submitted',
          NULLIF(concat_ws(E'\n\n', pa.motivation, pa.pitch), ''), pa.created_at, pa.funnel_id, pa.answers, premier)
  RETURNING id INTO aid;

  UPDATE public.public_applications SET status = 'converted', reviewed_by = auth.uid(), reviewed_at = now() WHERE id = _id;
  RETURN aid;
END $function$;

-- ═══ E-mails de transition (mis en file si le funnel l'active ; destinataire lu en base) ═══
CREATE OR REPLACE FUNCTION public.funnel_message_render(_tpl text, _nom text, _startup text, _appel text, _tour text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT replace(replace(replace(replace(coalesce(_tpl, ''), '{{nom}}', coalesce(_nom, '')), '{{startup}}', coalesce(_startup, '')), '{{appel}}', coalesce(_appel, '')), '{{tour}}', coalesce(_tour, ''))
$$;

CREATE OR REPLACE FUNCTION public.enqueue_funnel_message(_funnel uuid, _kind text, _email text, _nom text, _startup text, _tour text, _app uuid, _pub uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.application_funnels%ROWTYPE; m jsonb; appel text;
BEGIN
  IF _funnel IS NULL OR _email IS NULL OR btrim(_email) = '' THEN RETURN; END IF;
  SELECT * INTO f FROM public.application_funnels WHERE id = _funnel;
  IF NOT FOUND OR NOT f.notifications_enabled THEN RETURN; END IF;
  m := f.messages -> _kind;
  IF m IS NULL OR coalesce(m->>'enabled', 'true') = 'false' OR coalesce(btrim(m->>'subject'), '') = '' THEN RETURN; END IF;
  appel := f.title;
  INSERT INTO public.application_email_jobs (funnel_id, application_id, public_application_id, kind, recipient_email, subject, body, is_demo)
  VALUES (_funnel, _app, _pub, _kind, lower(btrim(_email)),
          public.funnel_message_render(m->>'subject', _nom, _startup, appel, _tour),
          public.funnel_message_render(m->>'body', _nom, _startup, appel, _tour), f.is_demo);
END $$;
REVOKE EXECUTE ON FUNCTION public.enqueue_funnel_message(uuid, text, text, text, text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_public_application_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.enqueue_funnel_message(NEW.funnel_id, 'submitted', NEW.email, NEW.full_name, NEW.startup_name, NULL, NULL, NEW.id);
  RETURN NEW;
END $$;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.public_applications'::regclass AND tgname='trg_public_application_message') THEN
    CREATE TRIGGER trg_public_application_message AFTER INSERT ON public.public_applications FOR EACH ROW EXECUTE FUNCTION public.tg_public_application_message();
  END IF;
END $do$;

CREATE OR REPLACE FUNCTION public.tg_application_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; tour text; kind text;
BEGIN
  IF NEW.funnel_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.current_round_id IS NOT DISTINCT FROM OLD.current_round_id THEN RETURN NEW; END IF;
  IF NEW.status = 'accepted' AND OLD.status <> 'accepted' THEN kind := 'accepted';
  ELSIF NEW.status = 'rejected' AND OLD.status <> 'rejected' THEN kind := 'rejected';
  ELSIF NEW.current_round_id IS DISTINCT FROM OLD.current_round_id AND NEW.current_round_id IS NOT NULL THEN kind := 'next_round';
  ELSE RETURN NEW;
  END IF;
  SELECT name, email, contact_person INTO s FROM public.startups WHERE id = NEW.startup_id;
  SELECT name INTO tour FROM public.application_rounds WHERE id = NEW.current_round_id;
  PERFORM public.enqueue_funnel_message(NEW.funnel_id, kind, s.email, s.contact_person, s.name, tour, NEW.id, NULL);
  RETURN NEW;
END $$;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.applications'::regclass AND tgname='trg_application_message') THEN
    CREATE TRIGGER trg_application_message AFTER UPDATE OF status, current_round_id ON public.applications FOR EACH ROW EXECUTE FUNCTION public.tg_application_message();
  END IF;
END $do$;

-- ═══ Mesure du funnel ═══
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
                          THEN r.project_id = f.project_id ELSE r.project_id IS NULL END), '[]'::jsonb)
  ) INTO res;
  RETURN res;
END $$;
REVOKE EXECUTE ON FUNCTION public.funnel_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.funnel_stats(uuid) TO authenticated;

-- ═══ Dossier pour l'évaluateur : formulaire et thèse du funnel, seulement s'il peut évaluer la candidature ═══
CREATE OR REPLACE FUNCTION public.get_application_funnel(_application uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('title', f.title, 'thesis', f.thesis, 'form_schema', f.form_schema)
  FROM public.applications a JOIN public.application_funnels f ON f.id = a.funnel_id
  WHERE a.id = _application AND public.can_evaluate_application(auth.uid(), _application)
$$;
REVOKE EXECUTE ON FUNCTION public.get_application_funnel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_application_funnel(uuid) TO authenticated;

-- Refus d'une candidature publique avant reprise : e-mail « non retenue » (si activé)
CREATE OR REPLACE FUNCTION public.tg_public_application_rejected_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'rejected' AND OLD.status IS DISTINCT FROM 'rejected' THEN
    PERFORM public.enqueue_funnel_message(NEW.funnel_id, 'rejected', NEW.email, NEW.full_name, NEW.startup_name, NULL, NULL, NEW.id);
  END IF;
  RETURN NEW;
END $$;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.public_applications'::regclass AND tgname='trg_public_application_rejected_message') THEN
    CREATE TRIGGER trg_public_application_rejected_message AFTER UPDATE OF status ON public.public_applications FOR EACH ROW EXECUTE FUNCTION public.tg_public_application_rejected_message();
  END IF;
END $do$;
