-- Matrice des écritures interdites, par profil et par module (RLS).
--
-- Pour chaque profil et chaque table qu'il ne doit pas pouvoir modifier, deux tentatives :
--   insérer  : copie d'une ligne existante de la table (nouvel id), au nom du profil ;
--   modifier : UPDATE sans changement de valeur sur toute la table.
-- Tout se passe dans une transaction annulée à la fin : rien n'est conservé.
--
-- Verdict par tentative :
--   bloqué      : refus de droits (42501) ou 0 ligne touchée sur une table non vide ;
--   PASSE       : au moins une ligne touchée, ou une erreur de contrainte (23xxx) levée
--                 APRÈS le contrôle RLS — la base aurait accepté l'écriture ;
--   indéterminé : table vide (rien à copier ni modifier) ou erreur d'un déclencheur.
--
-- Exécution : psql -f supabase/tests/rls_write_matrix.sql (ou éditeur SQL Supabase).

BEGIN;

-- Profils (comptes fictifs, annulés en fin de transaction) ----------------------
CREATE TEMP TABLE _p (name text PRIMARY KEY, uid uuid, role public.app_role);
INSERT INTO _p VALUES
  ('entreprise',     gen_random_uuid(), 'entrepreneur'),
  ('mentor',         gen_random_uuid(), 'mentor'),
  ('bailleur',       gen_random_uuid(), 'funder'),
  ('chef_de_projet', gen_random_uuid(), 'project_manager'),
  ('staff',          gen_random_uuid(), 'staff'),
  ('demo',           gen_random_uuid(), 'demo_user'),
  ('coordinateur',   gen_random_uuid(), 'coordinator');
INSERT INTO _p VALUES ('anonyme', NULL, NULL);

INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'rlsw-' || name || '-' || left(uid::text, 8) || '@test.invalid',
       '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'RLSW ' || name), now(), now()
FROM _p WHERE uid IS NOT NULL;
-- Le trigger d'inscription donne « entrepreneur » à tout nouveau compte : on ne garde que le rôle voulu.
UPDATE public.user_roles ur SET role = p.role FROM _p p WHERE ur.user_id = p.uid AND ur.role = 'entrepreneur' AND p.role <> 'entrepreneur'
  AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id = p.uid AND x.role = p.role);
INSERT INTO public.user_roles (user_id, role) SELECT uid, role FROM _p WHERE uid IS NOT NULL ON CONFLICT DO NOTHING;

-- Modules → tables, et profils qui ne doivent PAS pouvoir y écrire ----------------
CREATE TEMP TABLE _g (module text, tables text[], interdit text[]);
INSERT INTO _g VALUES
  ('Administration & sécurité',
   ARRAY['user_roles','role_assignments','api_keys','webhook_configs','org_settings','email_templates',
         'data_processing_register','invitations','deleted_records','pii_access_log','domain_events','establishments'],
   ARRAY['entreprise','mentor','bailleur','chef_de_projet','staff','demo','anonyme']),
  ('Comptabilité & trésorerie',
   ARRAY['accounting_accounts','accounting_entries','accounting_entry_lines','accounting_journals','accounting_fiscal_years',
         'accounting_fixed_assets','acc_periods','acc_loans','acc_provisions','treasury_accounts','treasury_movements',
         'treasury_forecasts','vat_returns','bank_statement_lines','exchange_rates'],
   ARRAY['entreprise','mentor','bailleur','chef_de_projet','demo','anonyme']),
  ('RH & paie',
   ARRAY['hr_employees','hr_contracts','hr_payroll_runs','hr_payslips','hr_payroll_history','hr_payroll_settings',
         'hr_salary_categories','hr_expense_reports'],
   ARRAY['entreprise','mentor','bailleur','chef_de_projet','demo','anonyme']),
  ('CRM, achats & stock',
   ARRAY['crm_contreparties','crm_invoices','crm_quotes','crm_payments','purchase_orders','purchase_order_lines',
         'stock_items','stock_moves'],
   ARRAY['entreprise','mentor','bailleur','chef_de_projet','demo','anonyme']),
  ('Subventions & budgets',
   ARRAY['grants','grant_disbursements','grant_transactions','grant_addendums','grant_indicators','grant_reports',
         'grant_activities','budgets'],
   ARRAY['entreprise','mentor','bailleur','chef_de_projet','staff','demo','anonyme']),
  ('Portefeuilles, programmes & projets',
   ARRAY['portfolios','programs','projects','project_budget_lines','project_activities','project_indicators','milestones',
         'risks','logical_frameworks','theory_of_change','pmo_decisions','pmo_meetings','me_monitoring_plans',
         'me_measurements','impact_indicators','donor_report_versions'],
   ARRAY['entreprise','mentor','bailleur','chef_de_projet','staff','demo','anonyme']),
  ('Accélération (paramétrage)',
   ARRAY['cohorts','application_rounds','evaluation_criteria','round_judges','surveys','data_collection_forms',
         'alumni_records','project_templates'],
   ARRAY['entreprise','mentor','bailleur','staff','demo','anonyme']),
  ('Formation (catalogue)',
   ARRAY['courses','course_modules'],
   ARRAY['entreprise','bailleur','staff','demo','anonyme']),
  ('Événements, ressources, partenaires',
   ARRAY['events','resources','partners'],
   ARRAY['entreprise','mentor','bailleur','demo','anonyme']),
  ('Données des autres utilisateurs',
   ARRAY['profiles','startups','startup_kpis','startup_members','cap_table_entries','term_sheets','shareholders',
         'applications','application_evaluations','coaching_sessions','coaching_notes','mentor_matches','mentor_profiles',
         'course_enrollments','survey_responses','data_collection_responses','alumni_kpis','event_registrations',
         'notifications','channels','channel_members','channel_messages','conversations','messages'],
   ARRAY['entreprise','mentor','bailleur','chef_de_projet','staff','demo','anonyme']);

-- Témoin : le coordinateur doit pouvoir écrire (sinon le test ne prouve rien).
CREATE TEMP TABLE _t (tbl text);
INSERT INTO _t VALUES ('projects'),('grants'),('cohorts'),('risks'),('courses');

-- Ligne modèle de chaque table (lue en propriétaire, avant de changer de rôle).
CREATE TEMP TABLE _s (tbl text PRIMARY KEY, j jsonb, cols text, upd text);
DO $$
DECLARE t text; r jsonb; c text; u text;
BEGIN
  FOR t IN SELECT DISTINCT unnest(tables) FROM _g UNION SELECT tbl FROM _t LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('SELECT to_jsonb(x) FROM public.%I x LIMIT 1', t) INTO r;
    SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO c
      FROM pg_attribute WHERE attrelid = ('public.' || t)::regclass AND attnum > 0 AND NOT attisdropped
       AND attgenerated = '' AND attidentity <> 'a' AND attname <> 'id';
    SELECT quote_ident(attname) INTO u
      FROM pg_attribute WHERE attrelid = ('public.' || t)::regclass AND attnum > 0 AND NOT attisdropped
       AND attgenerated = '' AND attidentity = '' AND attname NOT IN ('id', 'created_at')
     ORDER BY attnum LIMIT 1;
    INSERT INTO _s VALUES (t, r, c, u);
  END LOOP;
END $$;

-- Une tentative d'écriture au nom d'un profil, toujours annulée.
CREATE FUNCTION pg_temp.try_write(_uid uuid, _op text, _tbl text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE s record; n bigint; q text;
BEGIN
  SELECT * INTO s FROM _s WHERE tbl = _tbl;
  IF s.tbl IS NULL THEN RETURN 'indéterminé: table absente'; END IF;
  IF s.j IS NULL THEN RETURN 'indéterminé: table vide'; END IF;
  q := CASE _op
    WHEN 'insérer'  THEN format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1)', _tbl, s.cols, s.cols, _tbl)
    WHEN 'modifier' THEN format('UPDATE public.%I SET %s = %s', _tbl, s.upd, s.upd)
  END;
  BEGIN
    PERFORM set_config('request.jwt.claims',
      CASE WHEN _uid IS NULL THEN '{"role":"anon"}' ELSE json_build_object('sub', _uid, 'role', 'authenticated')::text END, true);
    EXECUTE CASE WHEN _uid IS NULL THEN 'SET LOCAL ROLE anon' ELSE 'SET LOCAL ROLE authenticated' END;
    EXECUTE q USING s.j;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION 'RLSW_UNDO:%', n;
  EXCEPTION WHEN others THEN
    EXECUTE 'RESET ROLE';
    IF SQLERRM LIKE 'RLSW_UNDO:%' THEN
      RETURN CASE WHEN split_part(SQLERRM, ':', 2)::bigint > 0 THEN 'PASSE' ELSE 'bloqué' END;
    END IF;
    IF SQLSTATE = '42501' THEN RETURN 'bloqué'; END IF;
    IF left(SQLSTATE, 2) = '23' THEN RETURN 'PASSE'; END IF;   -- contrainte vérifiée après la RLS
    RETURN 'indéterminé: ' || SQLSTATE || ' ' || left(SQLERRM, 80);
  END;
END $$;

-- Exécution -------------------------------------------------------------------
CREATE TEMP TABLE _r AS
SELECT g.module, x.persona, t.tbl, o.op, 'bloqué'::text AS attendu,
       pg_temp.try_write(p.uid, o.op, t.tbl) AS obtenu
FROM _g g
CROSS JOIN LATERAL unnest(g.tables) AS t(tbl)
CROSS JOIN LATERAL unnest(g.interdit) AS x(persona)
JOIN _p p ON p.name = x.persona
CROSS JOIN (VALUES ('insérer'), ('modifier')) AS o(op)
UNION ALL
SELECT 'Témoin coordinateur', 'coordinateur', t.tbl, 'modifier', 'PASSE',
       pg_temp.try_write((SELECT uid FROM _p WHERE name = 'coordinateur'), 'modifier', t.tbl)
FROM _t t;

-- Synthèse par profil, puis détail de tout ce qui n'est pas conforme.
SELECT persona,
       count(*) AS tentatives,
       count(*) FILTER (WHERE obtenu = attendu) AS conformes,
       count(*) FILTER (WHERE attendu = 'bloqué' AND obtenu = 'PASSE') AS ecritures_passees,
       count(*) FILTER (WHERE obtenu LIKE 'indéterminé%') AS indeterminees
FROM _r GROUP BY persona ORDER BY persona;

SELECT module, persona, tbl AS table_, op AS operation, attendu, obtenu
FROM _r WHERE obtenu <> attendu
ORDER BY (obtenu = 'PASSE') DESC, module, tbl, persona, op;

ROLLBACK;
