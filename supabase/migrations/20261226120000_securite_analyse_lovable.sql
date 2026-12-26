-- Analyse de sécurité Lovable du 26/12/2026.
-- Les corrections retenues sont celles de Lovable (drizzle/migrations/0001 et 0002), déjà appliquées en production.
-- 1) Retire la première version de correctif essayée uniquement sur la base de test (sans effet ailleurs).
DROP TRIGGER IF EXISTS trg_profiles_guard_admin_fields ON public.profiles;
DROP FUNCTION IF EXISTS public.tg_profiles_guard_admin_fields();
DROP POLICY IF EXISTS "user_roles_write_requires_aal2_ins" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_write_requires_aal2_upd" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_write_requires_aal2_del" ON public.user_roles;
DROP POLICY IF EXISTS "Users insert own disbursements" ON public.grant_disbursements;
CREATE POLICY "Users insert own disbursements" ON public.grant_disbursements
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = requested_by AND public.can_edit_grant(auth.uid(), grant_id));

-- 2) Applique les corrections Lovable là où elles manquent (bases créées depuis le dépôt).
DO $deploy$
BEGIN
  IF to_regprocedure('private.is_suspended(uuid)') IS NOT NULL THEN
    RETURN; -- déjà appliquées (production)
  END IF;
  EXECUTE $lov$
-- =====================================================================
-- 1. Suspension coupe les droits ; les tests de rôle ne sont plus sondables
-- =====================================================================
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_suspended(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = _user_id AND is_suspended)
$$;

CREATE OR REPLACE FUNCTION private.is_active_member(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = _user_id AND is_approved AND NOT coalesce(is_suspended, false))
$$;

REVOKE ALL ON FUNCTION private.is_suspended(uuid), private.is_active_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_suspended(uuid), private.is_active_member(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_admin_or_coordinator(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('super_admin', 'coordinator'))
     AND NOT private.is_suspended(_user_id)
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
     AND NOT private.is_suspended(_user_id)
$$;

CREATE OR REPLACE FUNCTION public.has_scoped_role(_user_id uuid, _role app_role, _scope_type text DEFAULT NULL::text, _scope_id uuid DEFAULT NULL::uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT private.is_suspended(_user_id) AND (
    EXISTS (
      SELECT 1 FROM public.role_assignments
      WHERE user_id = _user_id
        AND role = _role
        AND (expires_at IS NULL OR expires_at > now())
        AND (
          scope_type = 'global'
          OR (_scope_type IS NOT NULL AND scope_type = _scope_type AND (scope_id = _scope_id OR scope_id IS NULL))
        )
    ) OR (
      _scope_type IS NULL
      AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    )
  )
$$;

CREATE OR REPLACE FUNCTION public.user_accessible_portfolios(_user_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.id FROM (
    SELECT id FROM public.portfolios WHERE public.is_admin_or_coordinator(_user_id)
    UNION
    SELECT scope_id FROM public.role_assignments
    WHERE user_id = _user_id AND scope_type = 'portfolio' AND scope_id IS NOT NULL
      AND (expires_at IS NULL OR expires_at > now())
  ) x(id)
  WHERE NOT private.is_suspended(_user_id)
$$;

CREATE OR REPLACE FUNCTION public.user_accessible_programs(_user_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.id FROM (
    SELECT id FROM public.programs WHERE public.is_admin_or_coordinator(_user_id)
    UNION
    SELECT scope_id FROM public.role_assignments
    WHERE user_id = _user_id AND scope_type = 'program' AND scope_id IS NOT NULL
      AND (expires_at IS NULL OR expires_at > now())
    UNION
    SELECT p.id FROM public.programs p
    WHERE p.portfolio_id IN (
      SELECT scope_id FROM public.role_assignments
      WHERE user_id = _user_id AND scope_type = 'portfolio' AND scope_id IS NOT NULL
        AND (expires_at IS NULL OR expires_at > now())
    )
  ) x(id)
  WHERE NOT private.is_suspended(_user_id)
$$;

CREATE OR REPLACE FUNCTION public.user_accessible_projects(_user_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.id FROM (
    SELECT id FROM public.projects WHERE public.is_admin_or_coordinator(_user_id)
    UNION
    SELECT scope_id FROM public.role_assignments
    WHERE user_id = _user_id AND scope_type = 'project' AND scope_id IS NOT NULL
      AND (expires_at IS NULL OR expires_at > now())
    UNION
    SELECT id FROM public.projects WHERE owner_id = _user_id
    UNION
    SELECT pr.id FROM public.projects pr
    WHERE pr.program_id IN (SELECT public.user_accessible_programs(_user_id))
  ) x(id)
  WHERE NOT private.is_suspended(_user_id)
$$;

CREATE OR REPLACE FUNCTION public.can_access_project(_user_id uuid, _project_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _project_id IS NOT NULL AND NOT private.is_suspended(_user_id) AND (
    _project_id IN (SELECT public.user_accessible_projects(_user_id))
    OR EXISTS (
      SELECT 1 FROM public.projects p
      JOIN public.startup_members sm ON sm.startup_id = p.startup_id
      WHERE p.id = _project_id AND sm.user_id = _user_id
    )
  )
$$;

-- Les règles d'accès suivent la fonction déplacée ; les noms publics ne répondent plus que sur soi-même.
ALTER FUNCTION public.has_role(uuid, app_role) SET SCHEMA private;
ALTER FUNCTION public.has_scoped_role(uuid, app_role, text, uuid) SET SCHEMA private;
ALTER FUNCTION public.can_view_accounting(uuid) SET SCHEMA private;

DO $do$
DECLARE r record; d text;
BEGIN
  FOR r IN
    SELECT p.oid FROM pg_proc p
    WHERE p.pronamespace IN ('public'::regnamespace, 'private'::regnamespace)
      AND p.prokind = 'f'
      AND p.prosrc ~ '\m(has_role|has_scoped_role|can_view_accounting)\s*\('
  LOOP
    d := pg_get_functiondef(r.oid);
    d := regexp_replace(d, 'public\.(has_role|has_scoped_role|can_view_accounting)\s*\(', 'private.\1(', 'g');
    d := regexp_replace(d, '([^.a-zA-Z0-9_])(has_role|has_scoped_role|can_view_accounting)\s*\(', '\1private.\2(', 'g');
    EXECUTE d;
  END LOOP;
END $do$;

CREATE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin_or_coordinator(auth.uid())
    THEN private.has_role(_user_id, _role) ELSE false END
$$;
CREATE FUNCTION public.has_scoped_role(_user_id uuid, _role app_role, _scope_type text DEFAULT NULL::text, _scope_id uuid DEFAULT NULL::uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin_or_coordinator(auth.uid())
    THEN private.has_scoped_role(_user_id, _role, _scope_type, _scope_id) ELSE false END
$$;
CREATE FUNCTION public.can_view_accounting(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _user_id = auth.uid() OR auth.role() = 'service_role' OR public.is_admin_or_coordinator(auth.uid())
    THEN private.can_view_accounting(_user_id) ELSE false END
$$;
REVOKE ALL ON FUNCTION public.has_role(uuid, app_role), public.has_scoped_role(uuid, app_role, text, uuid), public.can_view_accounting(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role), public.has_scoped_role(uuid, app_role, text, uuid), public.can_view_accounting(uuid) TO authenticated, service_role;

-- Changement de rôle : second facteur exigé par la base, pas seulement par l'écran
CREATE POLICY user_roles_insert_requires_aal2 ON public.user_roles AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((select public.session_aal2()));
CREATE POLICY user_roles_update_requires_aal2 ON public.user_roles AS RESTRICTIVE FOR UPDATE TO authenticated USING ((select public.session_aal2())) WITH CHECK ((select public.session_aal2()));
CREATE POLICY user_roles_delete_requires_aal2 ON public.user_roles AS RESTRICTIVE FOR DELETE TO authenticated USING ((select public.session_aal2()));

-- Agenda par abonnement et clés d'API : coupés dès la suspension
CREATE OR REPLACE FUNCTION public.calendar_feed_items(_token text)
RETURNS TABLE(uid text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean, location text, url text, description text, updated_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT t.user_id INTO u FROM public.calendar_feed_tokens t WHERE t.token = _token;
  IF u IS NULL OR NOT private.is_active_member(u) THEN RETURN; END IF;
  UPDATE public.calendar_feed_tokens SET last_used_at = now() WHERE user_id = u;
  RETURN QUERY SELECT * FROM public.calendar_items_for_user(u);
END $$;

CREATE OR REPLACE FUNCTION public.verify_api_key(_prefix text, _hash text)
RETURNS TABLE(api_key_id uuid, user_id uuid, scopes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT k.id, k.user_id, k.scopes
  FROM public.api_keys k
  WHERE k.key_prefix = _prefix
    AND k.key_hash = _hash
    AND k.revoked_at IS NULL
    AND (k.expires_at IS NULL OR k.expires_at > now())
    AND NOT private.is_suspended(k.user_id)
  LIMIT 1
$$;

-- =====================================================================
-- 2. Fonctions de lecture : contrôle de l'appelant
-- =====================================================================
CREATE OR REPLACE FUNCTION public.get_cashflow_summary(_from date DEFAULT ((CURRENT_DATE - '6 mons'::interval))::date, _to date DEFAULT ((CURRENT_DATE + '6 mons'::interval))::date)
RETURNS TABLE(month_start date, inflow_xof numeric, outflow_xof numeric, net_xof numeric, cumulative_xof numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH monthly AS (
    SELECT date_trunc('month', occurred_on)::date AS m,
      SUM(CASE WHEN direction='in' THEN amount_xof ELSE 0 END) AS inflow,
      SUM(CASE WHEN direction='out' THEN amount_xof ELSE 0 END) AS outflow
    FROM public.treasury_consolidated
    WHERE occurred_on BETWEEN _from AND _to
      AND (auth.role() = 'service_role' OR private.can_view_accounting(auth.uid()))
    GROUP BY 1
  )
  SELECT m, inflow, outflow, inflow - outflow, SUM(inflow - outflow) OVER (ORDER BY m)
  FROM monthly ORDER BY m
$$;

CREATE OR REPLACE FUNCTION public.get_project_cost_breakdown(_project_id uuid, _from date DEFAULT NULL::date, _to date DEFAULT NULL::date)
RETURNS TABLE(source text, total_amount numeric, line_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.source, COALESCE(SUM(c.amount),0)::numeric, COUNT(*)::bigint
  FROM public.cost_imputation_consolidated c
  WHERE c.project_id = _project_id
    AND (auth.role() = 'service_role' OR private.can_view_accounting(auth.uid()) OR public.can_access_project(auth.uid(), _project_id))
    AND (_from IS NULL OR c.occurred_on >= _from)
    AND (_to IS NULL OR c.occurred_on <= _to)
  GROUP BY c.source ORDER BY 2 DESC
$$;

CREATE OR REPLACE FUNCTION public.compute_startup_health_score(p_startup_id uuid)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  kpi_count integer;
  recent_kpi_count integer;
  positive_trends integer;
  total_with_trend integer;
  score integer := 0;
  uid uuid := auth.uid();
BEGIN
  -- Mêmes personnes que la lecture de l'entreprise
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT (
    public.is_admin_or_coordinator(uid)
    OR private.has_role(uid, 'project_manager'::app_role)
    OR private.has_role(uid, 'investor'::app_role)
    OR EXISTS (SELECT 1 FROM public.startups s WHERE s.id = p_startup_id AND s.founder_id = uid)
    OR public.is_startup_member(uid, p_startup_id)
    OR EXISTS (SELECT 1 FROM public.mentor_matches mm WHERE mm.startup_id = p_startup_id
               AND (mm.mentor_id = uid OR mm.mentor_id IN (SELECT mp.id FROM public.mentor_profiles mp WHERE mp.user_id = uid)))
  ) THEN
    RETURN NULL;
  END IF;

  SELECT count(*) INTO kpi_count FROM public.startup_kpis WHERE startup_id = p_startup_id;
  IF kpi_count = 0 THEN RETURN 0; END IF;

  SELECT count(*) INTO recent_kpi_count FROM public.startup_kpis
  WHERE startup_id = p_startup_id AND recorded_at >= (now() - interval '90 days');

  SELECT count(*) FILTER (WHERE trend > 0), count(*)
  INTO positive_trends, total_with_trend
  FROM (
    SELECT metric_name,
      metric_value - lag(metric_value) OVER (PARTITION BY metric_name ORDER BY recorded_at) as trend
    FROM public.startup_kpis WHERE startup_id = p_startup_id
  ) sub WHERE trend IS NOT NULL;

  score := score + LEAST((SELECT count(DISTINCT metric_name) FROM public.startup_kpis WHERE startup_id = p_startup_id) * 5, 30);
  score := score + LEAST(recent_kpi_count * 3, 30);
  IF total_with_trend > 0 THEN
    score := score + (positive_trends * 40 / total_with_trend);
  END IF;

  RETURN LEAST(score, 100);
END $$;

CREATE OR REPLACE FUNCTION public.acc_piece_gaps(_fy uuid)
RETURNS TABLE(journal_code text, missing_seq bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT j.code, s.seq
  FROM public.accounting_entries e
  JOIN public.accounting_journals j ON j.id = e.journal_id
  JOIN LATERAL generate_series(1, (SELECT max(e2.piece_seq) FROM public.accounting_entries e2 WHERE e2.journal_id = e.journal_id AND e2.fiscal_year_id = _fy)) AS s(seq) ON true
  WHERE e.fiscal_year_id = _fy AND e.piece_seq IS NOT NULL
    AND (auth.role() = 'service_role' OR private.can_view_accounting(auth.uid()))
  GROUP BY j.code, e.journal_id, s.seq
  HAVING NOT EXISTS (
    SELECT 1 FROM public.accounting_entries e3
    WHERE e3.journal_id = e.journal_id AND e3.fiscal_year_id = _fy AND e3.piece_seq = s.seq
  )
  ORDER BY j.code, s.seq
$$;

CREATE OR REPLACE FUNCTION public.acc_verify_hash_chain(_fy uuid)
RETURNS TABLE(entry_id uuid, piece_ref text, problem text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r RECORD; _prev text := 'GENESIS'; _expected text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND auth.uid() IS NOT NULL AND NOT private.can_view_accounting(auth.uid()) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  FOR r IN SELECT e.id, e.piece_ref, e.entry_date, e.total_debit, e.total_credit, e.prev_hash, e.entry_hash
    FROM public.accounting_entries e
    WHERE e.fiscal_year_id = _fy AND e.status = 'validee' AND e.entry_hash IS NOT NULL
    ORDER BY e.validated_at NULLS LAST, e.created_at
  LOOP
    IF r.prev_hash IS DISTINCT FROM _prev THEN entry_id := r.id; piece_ref := r.piece_ref; problem := 'chaine_rompue'; RETURN NEXT; END IF;
    _expected := encode(extensions.digest(r.id::text || '|' || r.entry_date::text || '|' || COALESCE(r.piece_ref,'') || '|' ||
      r.total_debit::text || '|' || r.total_credit::text || '|' || r.prev_hash, 'sha256'), 'hex');
    IF r.entry_hash IS DISTINCT FROM _expected THEN entry_id := r.id; piece_ref := r.piece_ref; problem := 'contenu_modifie'; RETURN NEXT; END IF;
    _prev := r.entry_hash;
  END LOOP;
END $$;

DO $q$ BEGIN IF to_regprocedure('public.acc_fx_rate(text, date)') IS NOT NULL THEN REVOKE EXECUTE ON FUNCTION public.acc_fx_rate(text, date) FROM PUBLIC, anon, authenticated; END IF; END $q$;
DO $q$ BEGIN IF to_regprocedure('public.email_queue_dispatch()') IS NOT NULL THEN REVOKE EXECUTE ON FUNCTION public.email_queue_dispatch() FROM PUBLIC, anon, authenticated; END IF; END $q$;
DO $q$ BEGIN IF to_regprocedure('public.email_queue_wake()') IS NOT NULL THEN REVOKE EXECUTE ON FUNCTION public.email_queue_wake() FROM PUBLIC, anon, authenticated; END IF; END $q$;

-- =====================================================================
-- 3. Comptabilité : pas de double écriture
-- =====================================================================
CREATE OR REPLACE FUNCTION public.acc_allocate_result(_date date, _result numeric, _legal_reserve numeric, _other_reserves numeric, _dividends numeric, _retained numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_finance(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF round(_legal_reserve + _other_reserves + _dividends + _retained, 2) <> round(_result, 2) THEN RAISE EXCEPTION 'La répartition (%) doit égaler le résultat (%)', _legal_reserve + _other_reserves + _dividends + _retained, _result; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('acc_allocate_result'));
  IF EXISTS (
    SELECT 1 FROM accounting_entries e
    WHERE e.source_type = 'allocation' AND e.fiscal_year_id = acc_open_fy(_date)
      AND NOT EXISTS (SELECT 1 FROM accounting_entries x WHERE x.source_type = 'reversal' AND x.source_id = e.id)
  ) THEN
    RAISE EXCEPTION 'Le résultat de cet exercice est déjà affecté. Annulez d''abord l''écriture existante.';
  END IF;
  IF _result >= 0 THEN
    RETURN acc_make_entry(_date,'OD','Affectation du résultat','AFF-'||to_char(_date,'YYYY'),'allocation',NULL, jsonb_build_array(
      jsonb_build_object('a','131','d',_result), jsonb_build_object('a','111','c',_legal_reserve), jsonb_build_object('a','118','c',_other_reserves),
      jsonb_build_object('a','465','c',_dividends), jsonb_build_object('a','121','c',_retained)));
  ELSE
    RETURN acc_make_entry(_date,'OD','Affectation de la perte','AFF-'||to_char(_date,'YYYY'),'allocation',NULL, jsonb_build_array(
      jsonb_build_object('a','129','d',-_result), jsonb_build_object('a','139','c',-_result)));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.acc_fx_revaluation(_date date, _currency text, _rate numeric)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i crm_invoices; diff numeric; n int := 0; rem numeric;
BEGIN
  IF NOT public.can_manage_finance(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('acc_fx_revaluation'));
  FOR i IN SELECT * FROM crm_invoices v WHERE v.currency=_currency AND v.status NOT IN ('brouillon','annulee','payee') AND coalesce(v.exchange_rate,1) <> _rate
    -- une seule réévaluation active par facture et par exercice
    AND NOT EXISTS (
      SELECT 1 FROM accounting_entries e
      WHERE e.source_type = 'fx_revaluation' AND e.source_id = v.id AND e.fiscal_year_id = acc_open_fy(_date)
        AND NOT EXISTS (SELECT 1 FROM accounting_entries x WHERE x.source_type = 'reversal' AND x.source_id = e.id)
    )
  LOOP
    rem := coalesce(i.total,0) - coalesce(i.amount_paid,0);
    diff := round(rem * (_rate - coalesce(i.exchange_rate,1)));
    IF diff = 0 THEN CONTINUE; END IF;
    PERFORM acc_make_entry(_date,'OD','Écart de conversion '||i.invoice_number,'ECV-'||i.invoice_number,'fx_revaluation',i.id,
      CASE WHEN i.direction='emise' THEN
        CASE WHEN diff > 0 THEN jsonb_build_array(jsonb_build_object('a','4111','d',diff,'t',i.contrepartie_id), jsonb_build_object('a','47911','c',diff))
             ELSE jsonb_build_array(jsonb_build_object('a','47811','d',-diff), jsonb_build_object('a','4111','c',-diff,'t',i.contrepartie_id)) END
      ELSE
        CASE WHEN diff > 0 THEN jsonb_build_array(jsonb_build_object('a','47831','d',diff), jsonb_build_object('a','4011','c',diff,'t',i.contrepartie_id))
             ELSE jsonb_build_array(jsonb_build_object('a','4011','d',-diff,'t',i.contrepartie_id), jsonb_build_object('a','47931','c',-diff)) END
      END);
    n := n+1;
  END LOOP;
  INSERT INTO exchange_rates(currency,rate_date,rate) VALUES (_currency,_date,_rate) ON CONFLICT (currency,rate_date) DO UPDATE SET rate=excluded.rate;
  RETURN n;
END $$;

-- =====================================================================
-- 4. Champs réservés : contrôlés pour les écritures directes de l'application
--    (les fonctions internes de la base ne sont pas concernées)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.tg_guard_profile_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.is_approved := false; NEW.is_suspended := false; NEW.suspended_at := NULL;
    NEW.suspension_reason := NULL; NEW.is_anonymized := false;
  ELSIF NEW.is_approved IS DISTINCT FROM OLD.is_approved OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
     OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
     OR NEW.is_anonymized IS DISTINCT FROM OLD.is_anonymized OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'La validation et la suspension d''un compte sont gérées par l''administration' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_00_guard_profile_fields BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.tg_guard_profile_fields();

CREATE OR REPLACE FUNCTION public.tg_guard_application_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'submitted'; NEW.score := NULL; NEW.evaluator_id := NULL;
    NEW.evaluation_notes := NULL; NEW.reviewed_at := NULL;
  ELSE
    IF NEW.applicant_id IS DISTINCT FROM OLD.applicant_id THEN
      RAISE EXCEPTION 'Le candidat d''un dossier ne peut pas être changé' USING ERRCODE = '42501';
    END IF;
    IF OLD.status IN ('accepted', 'rejected') AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'La décision finale ne peut être modifiée que par la coordination' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_00_guard_application_fields BEFORE INSERT OR UPDATE ON public.applications
FOR EACH ROW EXECUTE FUNCTION public.tg_guard_application_fields();

CREATE OR REPLACE FUNCTION public.tg_guard_startup_insert()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  NEW.score := NULL; NEW.is_alumni := false; NEW.alumni_date := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_00_guard_startup_insert BEFORE INSERT ON public.startups
FOR EACH ROW EXECUTE FUNCTION public.tg_guard_startup_insert();

CREATE OR REPLACE FUNCTION public.tg_guard_expense_report()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE mine boolean; team boolean;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  mine := EXISTS (SELECT 1 FROM public.hr_employees e WHERE e.id = NEW.employee_id AND e.user_id = auth.uid());
  IF TG_OP = 'UPDATE' THEN
    mine := mine OR EXISTS (SELECT 1 FROM public.hr_employees e WHERE e.id = OLD.employee_id AND e.user_id = auth.uid());
  END IF;
  team := public.has_role(auth.uid(), 'staff'::app_role);
  -- L'équipe RH traite les notes des autres, jamais la sienne
  IF team AND NOT mine THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('draft', 'submitted') THEN
      RAISE EXCEPTION 'Une note de frais commence en brouillon ou soumise' USING ERRCODE = '42501';
    END IF;
    NEW.reviewed_at := NULL; NEW.reviewed_by := NULL; NEW.second_reviewed_at := NULL; NEW.second_reviewed_by := NULL;
    NEW.reimbursed_at := NULL; NEW.reimbursement_mois := NULL; NEW.reimbursement_annee := NULL;
  ELSE
    IF (NEW.status IS DISTINCT FROM OLD.status AND NEW.status NOT IN ('draft', 'submitted'))
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.second_reviewed_at IS DISTINCT FROM OLD.second_reviewed_at OR NEW.second_reviewed_by IS DISTINCT FROM OLD.second_reviewed_by
       OR NEW.reimbursed_at IS DISTINCT FROM OLD.reimbursed_at THEN
      RAISE EXCEPTION 'Vous ne pouvez pas valider votre propre note de frais' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_00_guard_expense_report BEFORE INSERT OR UPDATE ON public.hr_expense_reports
FOR EACH ROW EXECUTE FUNCTION public.tg_guard_expense_report();

CREATE OR REPLACE FUNCTION public.tg_guard_disbursement_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.status, 'pending') <> 'pending' OR coalesce(NEW.amount_approved, 0) <> 0 OR coalesce(NEW.amount_received, 0) <> 0
       OR NEW.approved_at IS NOT NULL OR NEW.approved_by IS NOT NULL OR NEW.received_at IS NOT NULL THEN
      RAISE EXCEPTION 'Seule la coordination approuve ou enregistre la réception d''une tranche' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.amount_approved IS DISTINCT FROM OLD.amount_approved
     OR NEW.amount_received IS DISTINCT FROM OLD.amount_received OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by OR NEW.received_at IS DISTINCT FROM OLD.received_at THEN
    RAISE EXCEPTION 'Seule la coordination approuve ou enregistre la réception d''une tranche' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_00_guard_disbursement_fields BEFORE INSERT OR UPDATE ON public.grant_disbursements
FOR EACH ROW EXECUTE FUNCTION public.tg_guard_disbursement_fields();

-- Jury d'entretien : membres de l'équipe, mentors, évaluateurs, experts, bailleurs, investisseurs
CREATE OR REPLACE FUNCTION private.is_jury_eligible(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT private.is_active_member(_user_id) AND EXISTS (
    SELECT 1 FROM public.user_roles r WHERE r.user_id = _user_id
      AND r.role::text IN ('super_admin','coordinator','staff','project_manager','mentor','evaluator','investor','funder','consultant_expert','consultant_coach')
  )
$$;
REVOKE ALL ON FUNCTION private.is_jury_eligible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_jury_eligible(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.list_jury_candidates()
RETURNS TABLE(user_id uuid, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.user_id, COALESCE(NULLIF(p.full_name, ''), 'Utilisateur')
  FROM public.profiles p
  WHERE private.is_jury_eligible(auth.uid()) AND private.is_jury_eligible(p.user_id)
    AND public.is_demo_user(p.user_id) = public.is_demo_user(auth.uid())
  ORDER BY 2
$$;
REVOKE ALL ON FUNCTION public.list_jury_candidates() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_jury_candidates() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.tg_guard_interviewers()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE added uuid;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  FOR added IN SELECT unnest(coalesce(NEW.interviewers, '{}'::uuid[])) LOOP
    IF TG_OP = 'UPDATE' AND added = ANY (coalesce(OLD.interviewers, '{}'::uuid[])) THEN CONTINUE; END IF;
    IF NOT private.is_jury_eligible(added) THEN
      RAISE EXCEPTION 'Ce compte ne peut pas faire partie du jury' USING ERRCODE = '42501';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_00_guard_interviewers BEFORE INSERT OR UPDATE ON public.application_interviews
FOR EACH ROW EXECUTE FUNCTION public.tg_guard_interviewers();

-- Note totale calculée par la base à partir des critères
CREATE OR REPLACE FUNCTION private.evaluation_total(_round uuid, _scores jsonb)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; v numeric; total numeric := 0;
BEGIN
  FOR c IN SELECT id, max_score, weight FROM public.evaluation_criteria WHERE round_id = _round LOOP
    v := coalesce(nullif(_scores ->> c.id::text, '')::numeric, 0);
    IF v < 0 OR v > coalesce(c.max_score, 10) THEN
      RAISE EXCEPTION 'Note hors barème (0 à %)', coalesce(c.max_score, 10) USING ERRCODE = '22023';
    END IF;
    total := total + v * coalesce(c.weight, 1);
  END LOOP;
  RETURN total;
END $$;
REVOKE ALL ON FUNCTION private.evaluation_total(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.evaluation_total(uuid, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.tg_compute_evaluation_score()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND EXISTS (
    SELECT 1 FROM public.applications a WHERE a.id = NEW.application_id AND a.applicant_id = auth.uid()
  ) AND NOT public.is_admin_or_coordinator(auth.uid()) THEN
    RAISE EXCEPTION 'Vous ne pouvez pas évaluer votre propre candidature' USING ERRCODE = '42501';
  END IF;
  NEW.total_score := private.evaluation_total(NEW.round_id, NEW.scores);
  RETURN NEW;
END $$;
CREATE TRIGGER trg_00_compute_evaluation_score BEFORE INSERT OR UPDATE ON public.application_evaluations
FOR EACH ROW EXECUTE FUNCTION public.tg_compute_evaluation_score();
-- Auteur d'une fiche alumni : toujours celui qui l'a créée
CREATE OR REPLACE FUNCTION public.tg_guard_created_by()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.created_by := auth.uid(); ELSE NEW.created_by := OLD.created_by; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_00_guard_created_by BEFORE INSERT OR UPDATE ON public.alumni_records
FOR EACH ROW EXECUTE FUNCTION public.tg_guard_created_by();
CREATE TRIGGER trg_00_guard_created_by BEFORE INSERT OR UPDATE ON public.alumni_kpis
FOR EACH ROW EXECUTE FUNCTION public.tg_guard_created_by();

-- Files d'e-mails : le navigateur ne peut pas changer destinataire ni contenu
REVOKE UPDATE ON public.application_email_jobs FROM anon, authenticated;
GRANT UPDATE (status) ON public.application_email_jobs TO authenticated;
REVOKE INSERT, UPDATE ON public.coaching_email_jobs FROM anon, authenticated;

-- Journal d'activité : écrit uniquement par la base
DROP POLICY IF EXISTS "System log activities" ON public.activity_log;

-- =====================================================================
-- 5. Règles de lecture
-- =====================================================================
DROP POLICY "Courses viewable by authenticated" ON public.courses;
CREATE POLICY "Courses viewable by authenticated" ON public.courses FOR SELECT TO authenticated USING (
  (select public.is_admin_or_coordinator((select auth.uid())))
  OR instructor_id = (select auth.uid())
  OR ((select private.is_active_member((select auth.uid()))) AND (
    (is_published = true AND (program_id IS NULL OR program_id IN (SELECT public.user_accessible_programs((select auth.uid())))))
    OR EXISTS (SELECT 1 FROM public.course_enrollments ce WHERE ce.course_id = courses.id AND ce.user_id = (select auth.uid()))
  ))
);

DROP POLICY "Modules viewable by authenticated" ON public.course_modules;
CREATE POLICY "Modules viewable by authenticated" ON public.course_modules FOR SELECT TO authenticated USING (
  (select public.is_admin_or_coordinator((select auth.uid())))
  OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_modules.course_id
             AND (c.is_published = true OR c.instructor_id = (select auth.uid())))
);

DROP POLICY "Surveys viewable by members" ON public.surveys;
CREATE POLICY "Surveys viewable by members" ON public.surveys FOR SELECT TO authenticated USING (
  (select public.is_admin_or_coordinator((select auth.uid())))
  OR created_by = (select auth.uid())
  OR (is_active = true AND (program_id IS NULL OR program_id IN (SELECT public.user_accessible_programs((select auth.uid())))))
);

DROP POLICY "Template sections readable by authenticated" ON public.project_template_sections;
CREATE POLICY "Template sections readable by authenticated" ON public.project_template_sections FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.project_templates t WHERE t.id = project_template_sections.template_id AND t.is_active)
);
DROP POLICY "Template budget lines readable by authenticated" ON public.project_template_budget_lines;
CREATE POLICY "Template budget lines readable by authenticated" ON public.project_template_budget_lines FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.project_templates t WHERE t.id = project_template_budget_lines.template_id AND t.is_active)
);
DROP POLICY "Template budget details readable by authenticated" ON public.project_template_budget_details;
CREATE POLICY "Template budget details readable by authenticated" ON public.project_template_budget_details FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.project_templates t WHERE t.id = project_template_budget_details.template_id AND t.is_active)
);

DROP POLICY "Members view messages" ON public.channel_messages;
CREATE POLICY "Members view messages" ON public.channel_messages FOR SELECT TO authenticated USING (
  (public.is_channel_member(channel_id, (select auth.uid()))
    AND (NOT coalesce(is_deleted, false) OR sender_id = (select auth.uid())))
  OR (select public.is_admin_or_coordinator((select auth.uid())))
);

DROP POLICY "Members view channels" ON public.channels;
CREATE POLICY "Members view channels" ON public.channels FOR SELECT TO authenticated USING (
  (NOT coalesce(is_archived, false) AND (channel_type = 'public' OR public.is_channel_member(id, (select auth.uid()))))
  OR (select public.is_admin_or_coordinator((select auth.uid())))
);

DROP POLICY "Members view attachments" ON public.message_attachments;
CREATE POLICY "Members view attachments" ON public.message_attachments FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.channel_messages cm
          JOIN public.channel_members cmb ON cmb.channel_id = cm.channel_id
          WHERE cm.id = message_attachments.message_id AND cmb.user_id = (select auth.uid())
            AND (NOT coalesce(cm.is_deleted, false) OR cm.sender_id = (select auth.uid())))
);

CREATE OR REPLACE FUNCTION public.can_read_message_attachment(_object_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.message_attachments ma
    JOIN public.channel_messages cm ON cm.id = ma.message_id
    JOIN public.channel_members cmb ON cmb.channel_id = cm.channel_id
    WHERE cmb.user_id = auth.uid()
      AND NOT coalesce(cm.is_deleted, false)
      AND (ma.file_url = _object_name
           OR right(ma.file_url, length('/message-attachments/' || _object_name)) = '/message-attachments/' || _object_name)
  )
$$;

CREATE OR REPLACE FUNCTION public.can_read_application_file(_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin_or_coordinator(auth.uid()) OR private.has_role(auth.uid(), 'staff'::app_role)
      OR EXISTS (SELECT 1 FROM public.applications a
                 WHERE (strpos(a.answers::text, 'fichier:' || _name || '|') > 0
                        OR EXISTS (SELECT 1 FROM public.application_round_submissions s WHERE s.application_id = a.id AND strpos(s.answers::text, 'fichier:' || _name || '|') > 0))
                   AND public.can_evaluate_application(auth.uid(), a.id))
$$;

DROP POLICY "PO lines viewable by members" ON public.purchase_order_lines;
CREATE POLICY "PO lines viewable by members" ON public.purchase_order_lines FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.purchase_orders po WHERE po.id = purchase_order_lines.purchase_order_id
          AND (public.is_admin_or_coordinator((select auth.uid()))
               OR public.can_access_project((select auth.uid()), po.project_id)
               OR public.can_access_grant((select auth.uid()), po.grant_id)))
);
DROP POLICY "POs viewable by members" ON public.purchase_orders;
CREATE POLICY "POs viewable by members" ON public.purchase_orders FOR SELECT TO authenticated USING (
  (select public.is_admin_or_coordinator((select auth.uid())))
  OR public.can_access_project((select auth.uid()), project_id)
  OR public.can_access_grant((select auth.uid()), grant_id)
);

DROP POLICY "Tasks viewable by members" ON public.tasks;
CREATE POLICY "Tasks viewable by members" ON public.tasks FOR SELECT TO authenticated USING (
  public.can_access_project((select auth.uid()), project_id)
  OR (assignee_id = (select auth.uid()) AND project_id IS NULL)
);
DROP POLICY "Assignees update tasks" ON public.tasks;
CREATE POLICY "Assignees update tasks" ON public.tasks FOR UPDATE TO authenticated USING (
  assignee_id = (select auth.uid()) AND (project_id IS NULL OR public.can_access_project((select auth.uid()), project_id))
);

DROP POLICY "Authenticated can read email templates" ON public.email_templates;
CREATE POLICY "Team reads email templates" ON public.email_templates FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = (select auth.uid())
          AND r.role::text IN ('super_admin','coordinator','staff','project_manager','mentor','consultant_coach'))
);

DROP POLICY IF EXISTS "Authenticated create conversations" ON public.conversations;

DROP POLICY IF EXISTS "Public read avatars" ON storage.objects;
CREATE POLICY "Owners read own avatar" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);
DROP POLICY IF EXISTS "Public read logos" ON storage.objects;
CREATE POLICY "Admins read logos" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'logos' AND public.is_admin_or_coordinator((select auth.uid())));

-- Noms de candidats : aucun lien cliquable glissé dans les e-mails automatiques
CREATE OR REPLACE FUNCTION public.funnel_message_render(_tpl text, _nom text, _startup text, _appel text, _tour text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT replace(replace(replace(replace(coalesce(_tpl, ''),
    '{{nom}}', regexp_replace(coalesce(_nom, ''), '(https?://|www\.)[^[:space:]]*|[<>"]', '', 'gi')),
    '{{startup}}', regexp_replace(coalesce(_startup, ''), '(https?://|www\.)[^[:space:]]*|[<>"]', '', 'gi')),
    '{{appel}}', coalesce(_appel, '')), '{{tour}}', coalesce(_tour, ''))
$$;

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
  $lov$;
END $deploy$;
