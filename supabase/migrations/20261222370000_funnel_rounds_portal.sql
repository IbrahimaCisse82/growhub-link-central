-- Funnels, suite (alignement AcceleratorApp) :
-- 1. formulaire complémentaire demandé au candidat à un tour ;
-- 2. entretiens planifiés depuis le tour ;
-- 3. questions ouvertes dans l'évaluation ;
-- 4. espace candidat accessible par un lien personnel (sans compte).

-- ═══ Colonnes ═══
ALTER TABLE public.application_rounds
  ADD COLUMN IF NOT EXISTS extra_form jsonb,
  ADD COLUMN IF NOT EXISTS evaluation_questions jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.application_evaluations
  ADD COLUMN IF NOT EXISTS answers jsonb;
ALTER TABLE public.application_funnels
  ADD COLUMN IF NOT EXISTS public_base_url text CHECK (public_base_url IS NULL OR public_base_url ~ '^https://[a-z0-9.-]+(/[A-Za-z0-9._/-]*)?$');
-- Lien personnel du candidat : jeton imprévisible, créé à la soumission
ALTER TABLE public.public_applications
  ADD COLUMN IF NOT EXISTS access_token uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS uq_public_applications_access_token ON public.public_applications(access_token);
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS public_application_id uuid REFERENCES public.public_applications(id) ON DELETE SET NULL;

-- ═══ Réponses du candidat aux formulaires complémentaires ═══
CREATE TABLE IF NOT EXISTS public.application_round_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  round_id uuid NOT NULL REFERENCES public.application_rounds(id) ON DELETE CASCADE,
  answers jsonb NOT NULL CHECK (jsonb_typeof(answers) = 'object' AND pg_column_size(answers) < 200000),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  is_demo boolean NOT NULL DEFAULT false,
  UNIQUE (application_id, round_id)
);

-- ═══ Entretiens ═══
CREATE TABLE IF NOT EXISTS public.application_interviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  round_id uuid REFERENCES public.application_rounds(id) ON DELETE SET NULL,
  scheduled_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 45 CHECK (duration_minutes BETWEEN 10 AND 480),
  location text,
  meeting_url text CHECK (meeting_url IS NULL OR meeting_url ~ '^https://'),
  interviewers uuid[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','done','cancelled')),
  notes text,
  created_by uuid DEFAULT auth.uid(),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_application_interviews_app ON public.application_interviews(application_id);

-- ═══ Sécurité ═══
ALTER TABLE public.application_round_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_interviews ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_manage_application(_user uuid, _application uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin_or_coordinator(_user)
      OR EXISTS (SELECT 1 FROM public.applications a WHERE a.id = _application AND a.project_id IS NOT NULL AND public.can_edit_project(_user, a.project_id))
$$;
REVOKE EXECUTE ON FUNCTION public.can_manage_application(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_application(uuid, uuid) TO authenticated;

DO $do$ BEGIN
  -- Réponses complémentaires : lisibles par qui peut évaluer ; écrites uniquement via submit_round_form
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_round_submissions' AND policyname='round_submissions_read') THEN
    CREATE POLICY round_submissions_read ON public.application_round_submissions FOR SELECT TO authenticated USING (public.can_evaluate_application(auth.uid(), application_id));
  END IF;
  -- Entretiens : l'équipe et le chef de projet gèrent ; les évaluateurs et intervieweurs lisent
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_interviews' AND policyname='interviews_manage') THEN
    CREATE POLICY interviews_manage ON public.application_interviews FOR ALL TO authenticated
      USING (public.can_manage_application(auth.uid(), application_id)) WITH CHECK (public.can_manage_application(auth.uid(), application_id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='application_interviews' AND policyname='interviews_read') THEN
    CREATE POLICY interviews_read ON public.application_interviews FOR SELECT TO authenticated
      USING (auth.uid() = ANY (interviewers) OR public.can_evaluate_application(auth.uid(), application_id));
  END IF;
END $do$;

DO $do$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['application_round_submissions','application_interviews'] LOOP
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
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.application_interviews'::regclass AND tgname='trg_updated_at') THEN
    CREATE TRIGGER trg_updated_at BEFORE UPDATE ON public.application_interviews FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.application_interviews'::regclass AND tgname='trg_audit') THEN
    CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.application_interviews FOR EACH ROW EXECUTE FUNCTION public.log_activity();
  END IF;
END $do$;

-- ═══ Lien de l'espace candidat ═══
CREATE OR REPLACE FUNCTION public.candidate_portal_link(_funnel uuid, _token uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN f.public_base_url IS NULL OR _token IS NULL THEN '' ELSE rtrim(f.public_base_url, '/') || '/candidature/' || _token::text END
  FROM public.application_funnels f WHERE f.id = _funnel
$$;
REVOKE EXECUTE ON FUNCTION public.candidate_portal_link(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Variables des e-mails : {{lien}} (espace candidat) et {{entretien}} en plus des précédentes
CREATE OR REPLACE FUNCTION public.funnel_message_render(_tpl text, _nom text, _startup text, _appel text, _tour text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT replace(replace(replace(replace(coalesce(_tpl, ''), '{{nom}}', coalesce(_nom, '')), '{{startup}}', coalesce(_startup, '')), '{{appel}}', coalesce(_appel, '')), '{{tour}}', coalesce(_tour, ''))
$$;

CREATE OR REPLACE FUNCTION public.enqueue_funnel_message(_funnel uuid, _kind text, _email text, _nom text, _startup text, _tour text, _app uuid, _pub uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.application_funnels%ROWTYPE; m jsonb; jeton uuid; lien text; entretien text; sujet text; corps text;
BEGIN
  IF _funnel IS NULL OR _email IS NULL OR btrim(_email) = '' THEN RETURN; END IF;
  SELECT * INTO f FROM public.application_funnels WHERE id = _funnel;
  IF NOT FOUND OR NOT f.notifications_enabled THEN RETURN; END IF;
  m := f.messages -> _kind;
  IF m IS NULL OR coalesce(m->>'enabled', 'true') = 'false' OR coalesce(btrim(m->>'subject'), '') = '' THEN RETURN; END IF;
  -- Jeton : celui de la candidature publique d'origine
  SELECT pa.access_token INTO jeton FROM public.public_applications pa
   WHERE pa.id = coalesce(_pub, (SELECT a.public_application_id FROM public.applications a WHERE a.id = _app));
  lien := public.candidate_portal_link(_funnel, jeton);
  SELECT to_char(i.scheduled_at AT TIME ZONE 'Africa/Dakar', 'DD/MM/YYYY à HH24"h"MI') || coalesce(' — ' || nullif(i.location, ''), '') || coalesce(' — ' || i.meeting_url, '')
    INTO entretien FROM public.application_interviews i
   WHERE i.application_id = _app AND i.status = 'scheduled' ORDER BY i.created_at DESC LIMIT 1;
  sujet := replace(replace(public.funnel_message_render(m->>'subject', _nom, _startup, f.title, _tour), '{{lien}}', coalesce(lien, '')), '{{entretien}}', coalesce(entretien, ''));
  corps := replace(replace(public.funnel_message_render(m->>'body', _nom, _startup, f.title, _tour), '{{lien}}', coalesce(lien, '')), '{{entretien}}', coalesce(entretien, ''));
  INSERT INTO public.application_email_jobs (funnel_id, application_id, public_application_id, kind, recipient_email, subject, body, is_demo)
  VALUES (_funnel, _app, _pub, _kind, lower(btrim(_email)), sujet, corps, f.is_demo);
END $$;
REVOKE EXECUTE ON FUNCTION public.enqueue_funnel_message(uuid, text, text, text, text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Entretien planifié ou déplacé : e-mail « entretien » au candidat (si activé)
CREATE OR REPLACE FUNCTION public.tg_interview_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a record; s record; tour text;
BEGIN
  IF NEW.status <> 'scheduled' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.scheduled_at IS NOT DISTINCT FROM OLD.scheduled_at AND NEW.location IS NOT DISTINCT FROM OLD.location
     AND NEW.meeting_url IS NOT DISTINCT FROM OLD.meeting_url AND OLD.status = 'scheduled' THEN RETURN NEW; END IF;
  SELECT funnel_id, startup_id INTO a FROM public.applications WHERE id = NEW.application_id;
  IF a.funnel_id IS NULL THEN RETURN NEW; END IF;
  SELECT name, email, contact_person INTO s FROM public.startups WHERE id = a.startup_id;
  SELECT name INTO tour FROM public.application_rounds WHERE id = NEW.round_id;
  PERFORM public.enqueue_funnel_message(a.funnel_id, 'interview', s.email, s.contact_person, s.name, tour, NEW.application_id, NULL);
  RETURN NEW;
END $$;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.application_interviews'::regclass AND tgname='trg_interview_message') THEN
    CREATE TRIGGER trg_interview_message AFTER INSERT OR UPDATE ON public.application_interviews FOR EACH ROW EXECUTE FUNCTION public.tg_interview_message();
  END IF;
END $do$;

-- ═══ Reprise : garde le lien avec la candidature publique (pour l'espace candidat) ═══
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
  IF premier IS NULL THEN
    SELECT id INTO premier FROM public.application_rounds
     WHERE project_id IS NULL AND is_active ORDER BY round_number LIMIT 1;
  END IF;

  INSERT INTO public.applications (startup_id, program_id, project_id, applicant_id, status, motivation, submitted_at, funnel_id, answers, current_round_id, public_application_id)
  VALUES (sid, pa.program_id, pa.project_id, auth.uid(), 'submitted',
          NULLIF(concat_ws(E'\n\n', pa.motivation, pa.pitch), ''), pa.created_at, pa.funnel_id, pa.answers, premier, pa.id)
  RETURNING id INTO aid;

  UPDATE public.public_applications SET status = 'converted', reviewed_by = auth.uid(), reviewed_at = now() WHERE id = _id;
  RETURN aid;
END $function$;

-- Candidatures déjà reprises : retrouver la candidature publique d'origine (même funnel, même e-mail)
UPDATE public.applications a SET public_application_id = pa.id
  FROM public.public_applications pa JOIN public.startups s ON lower(s.email) = lower(pa.email)
 WHERE a.public_application_id IS NULL AND a.funnel_id IS NOT NULL AND pa.funnel_id = a.funnel_id AND s.id = a.startup_id AND pa.status = 'converted';

-- ═══ Espace candidat (anonyme, par jeton) ═══
-- Ne renvoie que ce qui concerne le candidat : étape, tour, formulaire à compléter, entretien. Jamais de note ni d'évaluation.
CREATE OR REPLACE FUNCTION public.get_candidate_portal(_token uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE pa public.public_applications%ROWTYPE; a public.applications%ROWTYPE; f record; r record; i record; deja boolean; tours jsonb;
BEGIN
  SELECT * INTO pa FROM public.public_applications WHERE access_token = _token;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT f2.title, p.name AS project_name INTO f FROM public.application_funnels f2 JOIN public.projects p ON p.id = f2.project_id WHERE f2.id = pa.funnel_id;
  SELECT * INTO a FROM public.applications WHERE public_application_id = pa.id ORDER BY created_at DESC LIMIT 1;
  IF a.id IS NOT NULL THEN
    SELECT id, name, round_number, round_type, extra_form INTO r FROM public.application_rounds WHERE id = a.current_round_id;
    SELECT EXISTS (SELECT 1 FROM public.application_round_submissions WHERE application_id = a.id AND round_id = a.current_round_id) INTO deja;
    SELECT scheduled_at, duration_minutes, location, meeting_url INTO i FROM public.application_interviews
     WHERE application_id = a.id AND status = 'scheduled' AND scheduled_at > now() - interval '1 day' ORDER BY scheduled_at LIMIT 1;
    SELECT coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'round_number', x.round_number) ORDER BY x.round_number), '[]'::jsonb) INTO tours
      FROM public.application_rounds x
     WHERE x.is_active AND CASE WHEN EXISTS (SELECT 1 FROM public.application_rounds y WHERE y.project_id = a.project_id)
                                THEN x.project_id = a.project_id ELSE x.project_id IS NULL END;
  END IF;
  RETURN jsonb_build_object(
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

-- Dépôt du formulaire complémentaire du tour courant (une seule fois par tour)
CREATE OR REPLACE FUNCTION public.submit_round_form(_token uuid, _answers jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pa public.public_applications%ROWTYPE; a public.applications%ROWTYPE; r public.application_rounds%ROWTYPE;
BEGIN
  SELECT * INTO pa FROM public.public_applications WHERE access_token = _token;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lien invalide' USING ERRCODE = '42501'; END IF;
  SELECT * INTO a FROM public.applications WHERE public_application_id = pa.id ORDER BY created_at DESC LIMIT 1;
  IF a.id IS NULL OR a.status IN ('accepted','rejected') THEN RAISE EXCEPTION 'Aucun formulaire à compléter pour cette candidature' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.application_rounds WHERE id = a.current_round_id;
  IF r.id IS NULL OR r.extra_form IS NULL THEN RAISE EXCEPTION 'Aucun formulaire à compléter à cette étape' USING ERRCODE = '42501'; END IF;
  IF _answers IS NULL OR jsonb_typeof(_answers) <> 'object' OR pg_column_size(_answers) > 200000 THEN RAISE EXCEPTION 'Réponses invalides' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.application_round_submissions (application_id, round_id, answers, is_demo)
  VALUES (a.id, r.id, _answers, a.is_demo);
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Ce formulaire a déjà été envoyé' USING ERRCODE = '23505';
END $$;
GRANT EXECUTE ON FUNCTION public.submit_round_form(uuid, jsonb) TO anon, authenticated;

-- Le candidat récupère son lien juste après la soumission publique (le jeton n'est jamais lisible autrement)
CREATE OR REPLACE FUNCTION public.submit_public_application(_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE jeton uuid;
BEGIN
  INSERT INTO public.public_applications (funnel_id, full_name, email, phone, startup_name, sector, stage, website, pitch, motivation, answers)
  VALUES ((_payload->>'funnel_id')::uuid, _payload->>'full_name', _payload->>'email', nullif(_payload->>'phone',''), _payload->>'startup_name',
          nullif(_payload->>'sector',''), nullif(_payload->>'stage',''), nullif(_payload->>'website',''), nullif(_payload->>'pitch',''),
          nullif(_payload->>'motivation',''), _payload->'answers')
  RETURNING access_token INTO jeton;
  RETURN jeton;
END $$;
GRANT EXECUTE ON FUNCTION public.submit_public_application(jsonb) TO anon, authenticated;

-- Le jeton n'est lisible que par l'équipe programme (politique de lecture existante de public_applications) ;
-- un candidat ne peut pas lire la table : il ne connaît que son propre lien.
