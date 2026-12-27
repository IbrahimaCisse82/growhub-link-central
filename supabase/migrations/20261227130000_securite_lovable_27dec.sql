-- Analyse de sécurité Lovable du 27/12/2026 (25 points) : corrections de Lovable (drizzle/migrations/0003 et 0004),
-- déjà appliquées en production. Ne s'exécute que là où elles manquent (bases créées depuis le dépôt).
DO $deploy$
BEGIN
  IF to_regprocedure('public.tg_guard_own_exit()') IS NOT NULL THEN
    RETURN;
  END IF;
  EXECUTE $lov$
-- ───────── 1. Comptes suspendus : aucun droit, sur toutes les tables ─────────
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND c.relrowsecurity
      AND c.relname NOT IN ('profiles', 'cookie_consents')
  LOOP
    EXECUTE format('CREATE POLICY suspended_blocked ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT (SELECT private.is_suspended((SELECT auth.uid())))) WITH CHECK (NOT (SELECT private.is_suspended((SELECT auth.uid()))))', t.relname);
  END LOOP;
END $$;

-- Le profil reste lisible (écran « Compte suspendu ») mais n'est plus modifiable
CREATE POLICY suspended_no_insert ON public.profiles AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT (SELECT private.is_suspended((SELECT auth.uid()))));
CREATE POLICY suspended_no_update ON public.profiles AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (SELECT private.is_suspended((SELECT auth.uid()))));
CREATE POLICY suspended_no_delete ON public.profiles AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT (SELECT private.is_suspended((SELECT auth.uid()))));

CREATE POLICY suspended_blocked ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT private.is_suspended((SELECT auth.uid()))))
  WITH CHECK (NOT (SELECT private.is_suspended((SELECT auth.uid()))));

CREATE OR REPLACE VIEW public.profiles_safe WITH (security_invoker = off, security_barrier = true) AS
 SELECT id, user_id, full_name, avatar_url, bio, organization, "position", linkedin_url, is_approved, created_at, updated_at,
    CASE WHEN user_id = auth.uid() OR public.is_admin_or_coordinator(auth.uid()) THEN email ELSE NULL::text END AS email,
    CASE WHEN user_id = auth.uid() OR public.is_admin_or_coordinator(auth.uid()) THEN phone ELSE NULL::text END AS phone
   FROM public.profiles
  WHERE is_approved = true AND NOT private.is_suspended(auth.uid());

-- ───────── 2. Conversations privées : plus d'auto-ajout ─────────
ALTER POLICY "Users add participants to own conversations" ON public.conversation_participants
  WITH CHECK (public.is_admin_or_coordinator(auth.uid()));

-- Fonctions qui contournent les règles de lecture : refus aux comptes suspendus
CREATE OR REPLACE FUNCTION public.start_conversation(_other_user_id uuid, _title text DEFAULT NULL::text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  _conv_id uuid;
  _caller uuid := auth.uid();
BEGIN
  IF _caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF private.is_suspended(_caller) THEN RAISE EXCEPTION 'Compte suspendu' USING ERRCODE = '42501'; END IF;
  IF _caller = _other_user_id THEN RAISE EXCEPTION 'Cannot start conversation with yourself'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = _other_user_id AND is_approved = true) THEN
    RAISE EXCEPTION 'User not found';
  END IF;
  INSERT INTO public.conversations (title, is_group) VALUES (_title, false) RETURNING id INTO _conv_id;
  INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES (_conv_id, _caller);
  INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES (_conv_id, _other_user_id);
  RETURN _conv_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.open_direct_channel(_other uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  _me uuid := auth.uid();
  _id uuid;
  _my_name text;
  _other_name text;
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'Non authentifié' USING ERRCODE = '42501'; END IF;
  IF private.is_suspended(_me) THEN RAISE EXCEPTION 'Compte suspendu' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.list_dm_contacts() c WHERE c.user_id = _other) THEN
    RAISE EXCEPTION 'Ce contact n''est pas joignable en message direct' USING ERRCODE = '42501';
  END IF;
  SELECT c.id INTO _id FROM public.channels c
   WHERE c.channel_type = 'direct'
     AND EXISTS (SELECT 1 FROM public.channel_members m WHERE m.channel_id = c.id AND m.user_id = _me)
     AND EXISTS (SELECT 1 FROM public.channel_members m WHERE m.channel_id = c.id AND m.user_id = _other)
     AND (SELECT count(*) FROM public.channel_members m WHERE m.channel_id = c.id) = 2
   LIMIT 1;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  SELECT COALESCE(NULLIF(full_name, ''), 'Moi') INTO _my_name FROM public.profiles WHERE user_id = _me;
  SELECT COALESCE(NULLIF(full_name, ''), 'Contact') INTO _other_name FROM public.profiles WHERE user_id = _other;
  INSERT INTO public.channels (name, channel_type, created_by, icon)
  VALUES (COALESCE(_my_name, 'Moi') || ' · ' || COALESCE(_other_name, 'Contact'), 'direct', _me, '💬')
  RETURNING id INTO _id;
  INSERT INTO public.channel_members (channel_id, user_id, role) VALUES (_id, _me, 'owner'), (_id, _other, 'member');
  RETURN _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.search_messages(_query text, _channel_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, channel_id uuid, sender_id uuid, content text, created_at timestamp with time zone, channel_name text, rank real)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT cm.id, cm.channel_id, cm.sender_id, cm.content, cm.created_at, c.name AS channel_name,
    ts_rank(to_tsvector('french', cm.content), plainto_tsquery('french', _query)) AS rank
  FROM public.channel_messages cm
  JOIN public.channels c ON c.id = cm.channel_id
  JOIN public.channel_members cmb ON cmb.channel_id = cm.channel_id AND cmb.user_id = auth.uid()
  WHERE cm.is_deleted = false
    AND NOT private.is_suspended(auth.uid())
    AND to_tsvector('french', cm.content) @@ plainto_tsquery('french', _query)
    AND (_channel_id IS NULL OR cm.channel_id = _channel_id)
  ORDER BY rank DESC, cm.created_at DESC
  LIMIT 50;
$function$;

DO $$
DECLARE f record; d text;
BEGIN
  FOR f IN SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('compute_startup_health_score', 'my_calendar_token')
  LOOP
    d := pg_get_functiondef(f.oid);
    d := replace(d, E'public.is_admin_or_coordinator(uid)\n    OR private.has_role(uid, ''project_manager''', E'(NOT private.is_suspended(uid) AND EXISTS (SELECT 1 FROM public.startups x WHERE x.id = p_startup_id AND x.founder_id = uid))\n    OR public.is_admin_or_coordinator(uid)\n    OR private.has_role(uid, ''project_manager''');
    d := replace(d, E'OR EXISTS (SELECT 1 FROM public.startups s WHERE s.id = p_startup_id AND s.founder_id = uid)\n    OR public.is_startup_member(uid, p_startup_id)', 'OR (NOT private.is_suspended(uid) AND public.is_startup_member(uid, p_startup_id))');
    d := replace(d, 'OR EXISTS (SELECT 1 FROM public.mentor_matches mm WHERE mm.startup_id = p_startup_id', 'OR EXISTS (SELECT 1 FROM public.mentor_matches mm WHERE NOT private.is_suspended(uid) AND mm.startup_id = p_startup_id');
    d := replace(d, 'IF auth.uid() IS NULL THEN RAISE EXCEPTION ''Connexion requise''; END IF;', 'IF auth.uid() IS NULL THEN RAISE EXCEPTION ''Connexion requise''; END IF;
  IF private.is_suspended(auth.uid()) THEN RAISE EXCEPTION ''Compte suspendu'' USING ERRCODE = ''42501''; END IF;');
    EXECUTE d;
  END LOOP;
END $$;

-- ───────── 3. Contrôles d'accès : ne répondent que sur soi ─────────
ALTER FUNCTION public.can_access_project(uuid, uuid) SET SCHEMA private;
ALTER FUNCTION public.can_access_grant(uuid, uuid) SET SCHEMA private;
ALTER FUNCTION public.can_edit_project(uuid, uuid) SET SCHEMA private;
ALTER FUNCTION public.can_edit_grant(uuid, uuid) SET SCHEMA private;
ALTER FUNCTION public.can_edit_task(uuid, uuid) SET SCHEMA private;
ALTER FUNCTION public.can_evaluate_application(uuid, uuid) SET SCHEMA private;
ALTER FUNCTION public.can_manage_application(uuid, uuid) SET SCHEMA private;
ALTER FUNCTION public.can_manage_funnel(uuid, uuid) SET SCHEMA private;

-- Les fonctions internes continuent d'interroger la version complète
DO $$
DECLARE f record; d text;
  names text := 'can_access_project|can_access_grant|can_edit_project|can_edit_grant|can_edit_task|can_evaluate_application|can_manage_application|can_manage_funnel';
BEGIN
  FOR f IN SELECT p.oid FROM pg_proc p WHERE p.pronamespace IN ('public'::regnamespace, 'private'::regnamespace)
    AND p.prokind = 'f' AND p.prosrc ~ ('\m(' || names || ')\s*\(')
  LOOP
    d := pg_get_functiondef(f.oid);
    d := regexp_replace(d, 'public\.(' || names || ')(\s*\()', 'private.\1\2', 'g');
    d := regexp_replace(d, '([^.\w])(' || names || ')(\s*\()', '\1private.\2\3', 'g');
    EXECUTE d;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION private.can_edit_task(_user_id uuid, _task_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT NOT private.is_suspended(_user_id) AND EXISTS (
    SELECT 1 FROM public.tasks t
    WHERE t.id = _task_id
      AND (t.assignee_id = _user_id
           OR public.is_admin_or_coordinator(_user_id)
           OR (t.project_id IS NOT NULL AND private.can_edit_project(_user_id, t.project_id)))
  )
$function$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('can_access_project', '_user_id', '_project_id'),
    ('can_access_grant', '_user_id', '_grant_id'),
    ('can_edit_project', '_user_id', '_project_id'),
    ('can_edit_grant', '_user_id', '_grant_id'),
    ('can_edit_task', '_user_id', '_task_id'),
    ('can_evaluate_application', '_user_id', '_application_id'),
    ('can_manage_application', '_user', '_application'),
    ('can_manage_funnel', '_user', '_project')) v(fn, a, b)
  LOOP
    EXECUTE format($w$CREATE FUNCTION public.%1$I(%2$I uuid, %3$I uuid) RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
      'SELECT CASE WHEN %2$I = auth.uid() OR auth.role() = ''service_role'' OR public.is_admin_or_coordinator(auth.uid())
        THEN private.%1$I(%2$I, %3$I) ELSE false END'$w$, r.fn, r.a, r.b);
    EXECUTE format('REVOKE ALL ON FUNCTION public.%I(uuid, uuid) FROM PUBLIC, anon', r.fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(uuid, uuid) TO authenticated, service_role', r.fn);
    EXECUTE format('REVOKE ALL ON FUNCTION private.%I(uuid, uuid) FROM PUBLIC, anon', r.fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION private.%I(uuid, uuid) TO authenticated, service_role', r.fn);
  END LOOP;
END $$;

-- ───────── 4. Messages supprimés : visibles de leur seul auteur ─────────
ALTER POLICY "Members view messages" ON public.channel_messages USING (
  (public.is_channel_member(channel_id, (SELECT auth.uid())) OR (SELECT public.is_admin_or_coordinator((SELECT auth.uid()))))
  AND (NOT COALESCE(is_deleted, false) OR sender_id = (SELECT auth.uid()))
);

-- ───────── 5. RH : personne n'enregistre sa propre sortie ─────────
CREATE OR REPLACE FUNCTION public.tg_guard_own_exit() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE emp uuid[];
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN COALESCE(NEW, OLD); END IF;
  emp := CASE TG_OP WHEN 'INSERT' THEN ARRAY[NEW.employee_id] WHEN 'DELETE' THEN ARRAY[OLD.employee_id] ELSE ARRAY[OLD.employee_id, NEW.employee_id] END;
  IF EXISTS (SELECT 1 FROM public.hr_employees e WHERE e.id = ANY (emp) AND e.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Vous ne pouvez pas enregistrer ou modifier votre propre sortie : une autre personne des RH doit le faire' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$;
CREATE TRIGGER trg_00_guard_own_exit BEFORE INSERT OR UPDATE OR DELETE ON public.hr_exits
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_own_exit();

CREATE OR REPLACE FUNCTION public.tg_guard_own_employee_link() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND OLD.user_id = auth.uid()
     AND (TG_OP = 'DELETE' OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    RAISE EXCEPTION 'Vous ne pouvez pas détacher ou supprimer votre propre fiche salarié' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$;
CREATE TRIGGER trg_00_guard_own_employee_link BEFORE UPDATE OR DELETE ON public.hr_employees
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_own_employee_link();

-- ───────── 6. Projet validé : description et document réservés à la coordination ─────────
CREATE OR REPLACE FUNCTION public.tg_guard_project_fields() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.validation_status, 'draft') NOT IN ('draft', 'pending_review') THEN
      RAISE EXCEPTION 'La validation d''un projet est réservée à la coordination' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NEW.validation_status IS DISTINCT FROM OLD.validation_status
       AND NOT (COALESCE(OLD.validation_status, 'draft') IN ('draft', 'rejected') AND NEW.validation_status IN ('draft', 'pending_review')) THEN
      RAISE EXCEPTION 'La validation d''un projet est réservée à la coordination' USING ERRCODE = '42501';
    END IF;
    IF OLD.validation_status = 'validated' AND (NEW.metadata IS DISTINCT FROM OLD.metadata OR NEW.description IS DISTINCT FROM OLD.description) THEN
      RAISE EXCEPTION 'Projet validé : seule la coordination modifie sa description et son document' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $function$;
CREATE TRIGGER trg_00_guard_project_fields BEFORE INSERT OR UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_project_fields();

-- ───────── 7. Candidatures : évaluateur désigné par la coordination, jurés éligibles ─────────
CREATE OR REPLACE FUNCTION public.tg_guard_application_fields() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.evaluator_id IS DISTINCT FROM OLD.evaluator_id AND NEW.evaluator_id IS NOT NULL
     AND NOT private.is_jury_eligible(NEW.evaluator_id) THEN
    RAISE EXCEPTION 'Ce compte ne peut pas évaluer une candidature' USING ERRCODE = '42501';
  END IF;
  IF public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'submitted'; NEW.score := NULL; NEW.evaluator_id := NULL;
    NEW.evaluation_notes := NULL; NEW.reviewed_at := NULL;
  ELSE
    IF NEW.applicant_id IS DISTINCT FROM OLD.applicant_id THEN
      RAISE EXCEPTION 'Le candidat d''un dossier ne peut pas être changé' USING ERRCODE = '42501';
    END IF;
    IF NEW.evaluator_id IS DISTINCT FROM OLD.evaluator_id THEN
      RAISE EXCEPTION 'L''évaluateur d''une candidature est désigné par la coordination' USING ERRCODE = '42501';
    END IF;
    IF OLD.status IN ('accepted', 'rejected') AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'La décision finale ne peut être modifiée que par la coordination' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.tg_guard_round_evaluator() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND NOT private.is_jury_eligible(NEW.user_id) THEN
    RAISE EXCEPTION 'Ce compte ne peut pas faire partie du jury' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$;
CREATE TRIGGER trg_00_guard_round_evaluator BEFORE INSERT OR UPDATE ON public.application_round_evaluators
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_round_evaluator();

-- ───────── 8. Comptabilité : une ligne ne quitte pas une écriture validée ou un exercice clos ─────────
CREATE OR REPLACE FUNCTION public.acc_guard_lines() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _locked boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.accounting_entries
    WHERE status = 'validee'
      AND id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.entry_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.entry_id END)
  ) INTO _locked;
  IF _locked THEN
    IF TG_OP = 'UPDATE'
       AND NEW.account_code IS NOT DISTINCT FROM OLD.account_code
       AND NEW.debit IS NOT DISTINCT FROM OLD.debit
       AND NEW.credit IS NOT DISTINCT FROM OLD.credit
       AND NEW.label IS NOT DISTINCT FROM OLD.label
       AND NEW.entry_id IS NOT DISTINCT FROM OLD.entry_id THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Écriture validée : lignes non modifiables';
  END IF;
  RETURN COALESCE(NEW, OLD);
END; $function$;

CREATE OR REPLACE FUNCTION public.acc_guard_closed_period() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _fys uuid[];
BEGIN
  IF TG_TABLE_NAME = 'accounting_entries' THEN
    _fys := ARRAY[CASE WHEN TG_OP <> 'INSERT' THEN OLD.fiscal_year_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.fiscal_year_id END];
  ELSE
    SELECT array_agg(fiscal_year_id) INTO _fys FROM public.accounting_entries
     WHERE id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.entry_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.entry_id END);
  END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_fiscal_years WHERE id = ANY (_fys) AND status = 'closed') THEN
    RAISE EXCEPTION 'Exercice clôturé : opération interdite';
  END IF;
  RETURN COALESCE(NEW, OLD);
END; $function$;

CREATE OR REPLACE FUNCTION public.acc_recalc_entry_totals() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  UPDATE public.accounting_entries e
     SET total_debit = COALESCE((SELECT SUM(debit) FROM public.accounting_entry_lines WHERE entry_id = e.id), 0),
         total_credit = COALESCE((SELECT SUM(credit) FROM public.accounting_entry_lines WHERE entry_id = e.id), 0),
         updated_at = now()
   WHERE e.id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.entry_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.entry_id END)
     AND (e.status IS DISTINCT FROM 'validee' OR TG_OP <> 'UPDATE');
  RETURN NULL;
END; $function$;

-- ───────── 9. Destinations des webhooks : Super Admin seulement ─────────
CREATE POLICY webhook_destinations_insert ON public.webhook_configs AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (private.has_role((SELECT auth.uid()), 'super_admin'::public.app_role));
CREATE POLICY webhook_destinations_update ON public.webhook_configs AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (private.has_role((SELECT auth.uid()), 'super_admin'::public.app_role))
  WITH CHECK (private.has_role((SELECT auth.uid()), 'super_admin'::public.app_role));
CREATE POLICY webhook_destinations_delete ON public.webhook_configs AS RESTRICTIVE FOR DELETE TO authenticated
  USING (private.has_role((SELECT auth.uid()), 'super_admin'::public.app_role));

-- Une clé d'API ne peut pas être fabriquée ni détournée au nom d'un autre
CREATE OR REPLACE FUNCTION public.tg_guard_api_key() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR private.has_role(auth.uid(), 'super_admin'::public.app_role) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Une clé se crée pour son propre compte' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.user_id IS DISTINCT FROM OLD.user_id OR (OLD.user_id IS DISTINCT FROM auth.uid() AND (
        NEW.key_hash IS DISTINCT FROM OLD.key_hash OR NEW.key_prefix IS DISTINCT FROM OLD.key_prefix
        OR NEW.scopes IS DISTINCT FROM OLD.scopes OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
        OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL))) THEN
    RAISE EXCEPTION 'La clé d''un autre compte peut seulement être révoquée' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$;
CREATE TRIGGER trg_00_guard_api_key BEFORE INSERT OR UPDATE ON public.api_keys
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_api_key();

-- ───────── 10. Coaching : une seule notification de confirmation / d'annulation ─────────
ALTER TABLE public.coaching_sessions
  ADD COLUMN IF NOT EXISTS confirmation_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancellation_notified_at timestamptz;

CREATE OR REPLACE FUNCTION public.tg_mark_coaching_notified() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.confirmation_notified_at := NULL;
    NEW.cancellation_notified_at := NULL;
    RETURN NEW;
  END IF;
  NEW.confirmation_notified_at := OLD.confirmation_notified_at;
  NEW.cancellation_notified_at := OLD.cancellation_notified_at;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'confirmed' AND OLD.confirmation_notified_at IS NULL THEN NEW.confirmation_notified_at := now(); END IF;
    IF NEW.status = 'cancelled' AND OLD.cancellation_notified_at IS NULL THEN NEW.cancellation_notified_at := now(); END IF;
  END IF;
  RETURN NEW;
END $function$;
CREATE TRIGGER trg_mark_coaching_notified BEFORE INSERT OR UPDATE ON public.coaching_sessions
  FOR EACH ROW EXECUTE FUNCTION public.tg_mark_coaching_notified();

DO $$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.notify_coaching_session()'::regprocedure);
  d := replace(d, 'IF NEW.status = ''confirmed'' THEN', 'IF NEW.status = ''confirmed'' AND OLD.confirmation_notified_at IS NULL THEN');
  d := replace(d, 'ELSIF NEW.status = ''cancelled'' THEN', 'ELSIF NEW.status = ''cancelled'' AND OLD.cancellation_notified_at IS NULL THEN');
  EXECUTE d;
END $$;

-- ───────── 11. Demandes RGPD : dates fixées par le système ─────────
DROP POLICY "users create own export requests" ON public.data_export_requests;
REVOKE INSERT ON public.data_export_requests FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_guard_deletion_request() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'scheduled'; NEW.requested_at := now(); NEW.scheduled_for := now() + interval '30 days';
    NEW.cancelled_at := NULL; NEW.completed_at := NULL; NEW.created_at := now();
    RETURN NEW;
  END IF;
  IF NEW.status NOT IN ('scheduled', 'cancelled') OR OLD.status = 'completed' THEN
    RAISE EXCEPTION 'Seule la demande ou son annulation est possible' USING ERRCODE = '42501';
  END IF;
  NEW.completed_at := OLD.completed_at; NEW.created_at := OLD.created_at;
  IF NEW.status = 'cancelled' THEN
    NEW.requested_at := OLD.requested_at; NEW.scheduled_for := OLD.scheduled_for; NEW.cancelled_at := now();
  ELSIF OLD.status = 'scheduled' THEN
    NEW.requested_at := OLD.requested_at; NEW.scheduled_for := OLD.scheduled_for; NEW.cancelled_at := NULL;
  ELSE
    NEW.requested_at := now(); NEW.scheduled_for := now() + interval '30 days'; NEW.cancelled_at := NULL;
  END IF;
  RETURN NEW;
END $function$;
CREATE TRIGGER trg_00_guard_deletion_request BEFORE INSERT OR UPDATE ON public.account_deletion_requests
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_deletion_request();

CREATE OR REPLACE FUNCTION public.tg_guard_deletion_request() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  -- La coordination garde la main sur les demandes des autres, pas sur les dates de la sienne
  IF TG_OP = 'UPDATE' AND OLD.user_id IS DISTINCT FROM auth.uid() AND public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'scheduled'; NEW.requested_at := now(); NEW.scheduled_for := now() + interval '30 days';
    NEW.cancelled_at := NULL; NEW.completed_at := NULL; NEW.created_at := now();
    RETURN NEW;
  END IF;
  IF NEW.status NOT IN ('scheduled', 'cancelled') OR OLD.status = 'completed' THEN
    RAISE EXCEPTION 'Seule la demande ou son annulation est possible' USING ERRCODE = '42501';
  END IF;
  NEW.completed_at := OLD.completed_at; NEW.created_at := OLD.created_at;
  IF NEW.status = 'cancelled' THEN
    NEW.requested_at := OLD.requested_at; NEW.scheduled_for := OLD.scheduled_for; NEW.cancelled_at := now();
  ELSIF OLD.status = 'scheduled' THEN
    NEW.requested_at := OLD.requested_at; NEW.scheduled_for := OLD.scheduled_for; NEW.cancelled_at := NULL;
  ELSE
    NEW.requested_at := now(); NEW.scheduled_for := now() + interval '30 days'; NEW.cancelled_at := NULL;
  END IF;
  RETURN NEW;
END $function$;
  $lov$;
END $deploy$;
