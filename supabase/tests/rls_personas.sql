-- Tests d'accès par rôle (RLS), à exécuter sur une base de test complète (toutes migrations).
--
-- Tout se passe dans une transaction annulée à la fin : personas et données de test
-- disparaissent, rien n'est modifié. Chaque contrôle est exécuté en se faisant passer pour
-- l'utilisateur (rôle « authenticated » + jeton simulé), ou pour un visiteur anonyme.
--
-- Résultat : une ligne par contrôle, ok = true attendu partout.
--   lire   : « 0 » = ne doit rien voir (ou accès refusé) ; « >0 » = doit voir des lignes
--   écrire : « bloqué » = erreur ou 0 ligne touchée ; « autorisé » = au moins une ligne
--
-- Exécution : psql -f supabase/tests/rls_personas.sql (ou via l'éditeur SQL Supabase).

BEGIN;

-- Personas -------------------------------------------------------------------
CREATE TEMP TABLE _p (name text PRIMARY KEY, uid uuid, role public.app_role);
INSERT INTO _p VALUES
  ('entrepreneur',    gen_random_uuid(), 'entrepreneur'),
  ('entrepreneur_b',  gen_random_uuid(), 'entrepreneur'),
  ('mentor',          gen_random_uuid(), 'mentor'),
  ('funder',          gen_random_uuid(), 'funder'),
  ('project_manager', gen_random_uuid(), 'project_manager'),
  ('demo_user',       gen_random_uuid(), 'demo_user'),
  ('coordinator',     gen_random_uuid(), 'coordinator');

INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'rls-' || name || '-' || left(uid::text, 8) || '@test.invalid',
       '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'RLS ' || name), now(), now()
FROM _p;

-- Rôle de chaque persona (le trigger d'inscription ajoute aussi « entrepreneur », sans incidence ici)
INSERT INTO public.user_roles (user_id, role) SELECT uid, role FROM _p ON CONFLICT DO NOTHING;

-- Données de test que les personas ne doivent pas voir --------------------------
INSERT INTO public.hr_employees (matricule, prenom, nom) VALUES ('RLS-001', 'Test', 'Salarié');
INSERT INTO public.accounting_entries (label) VALUES ('RLS écriture de test');
INSERT INTO public.accounting_fiscal_years (label, start_date, end_date)
SELECT 'RLS exercice', date_trunc('year', now())::date, (date_trunc('year', now()) + interval '1 year - 1 day')::date
WHERE NOT EXISTS (SELECT 1 FROM public.accounting_fiscal_years WHERE status = 'open' AND current_date BETWEEN start_date AND end_date);
WITH a AS (INSERT INTO public.treasury_accounts (name, account_code) VALUES ('RLS banque', '521RLS') RETURNING id)
INSERT INTO public.treasury_movements (direction, category, label, amount, treasury_account_id, counterpart_account)
SELECT 'encaissement', 'test', 'RLS mouvement', 1000, id, '411000' FROM a;
INSERT INTO public.startups (name, founder_id)
SELECT 'RLS startup B', uid FROM _p WHERE name = 'entrepreneur_b';
-- Un projet et une subvention existent déjà dans la base de test ; sinon on en crée.
INSERT INTO public.portfolios (name) SELECT 'RLS portefeuille' WHERE NOT EXISTS (SELECT 1 FROM public.projects);
INSERT INTO public.programs (name, portfolio_id)
SELECT 'RLS programme', (SELECT id FROM public.portfolios WHERE name = 'RLS portefeuille')
WHERE NOT EXISTS (SELECT 1 FROM public.projects);
INSERT INTO public.projects (name, program_id)
SELECT 'RLS projet', (SELECT id FROM public.programs WHERE name = 'RLS programme')
WHERE NOT EXISTS (SELECT 1 FROM public.projects);

-- Outils ----------------------------------------------------------------------
-- Compte les lignes visibles pour un utilisateur (NULL = visiteur anonyme). -1 = accès refusé.
CREATE FUNCTION pg_temp.visible(_uid uuid, _q text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM set_config('request.jwt.claims',
    CASE WHEN _uid IS NULL THEN '{"role":"anon"}' ELSE json_build_object('sub', _uid, 'role', 'authenticated')::text END, true);
  EXECUTE CASE WHEN _uid IS NULL THEN 'SET LOCAL ROLE anon' ELSE 'SET LOCAL ROLE authenticated' END;
  EXECUTE 'SELECT count(*) FROM (' || _q || ') x' INTO n;
  EXECUTE 'RESET ROLE';
  RETURN n;
EXCEPTION WHEN others THEN
  EXECUTE 'RESET ROLE';
  RETURN -1;
END $$;

-- Tente une écriture puis l'annule. Renvoie le nombre de lignes touchées, -1 si refusée.
CREATE FUNCTION pg_temp.attempt(_uid uuid, _q text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claims',
      CASE WHEN _uid IS NULL THEN '{"role":"anon"}' ELSE json_build_object('sub', _uid, 'role', 'authenticated')::text END, true);
    EXECUTE CASE WHEN _uid IS NULL THEN 'SET LOCAL ROLE anon' ELSE 'SET LOCAL ROLE authenticated' END;
    EXECUTE _q;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION 'RLS_UNDO:%', n;
  EXCEPTION WHEN others THEN
    EXECUTE 'RESET ROLE';
    IF SQLERRM LIKE 'RLS_UNDO:%' THEN RETURN split_part(SQLERRM, ':', 2)::bigint; END IF;
    RETURN -1;
  END;
END $$;

-- Contrôles -------------------------------------------------------------------
CREATE TEMP TABLE _c (persona text, action text, expected text, label text, q text);
INSERT INTO _c VALUES
  -- Visiteur anonyme : rien
  ('anon', 'lire', '0', 'profils',                 'SELECT 1 FROM public.profiles'),
  ('anon', 'lire', '0', 'vue des profils',         'SELECT 1 FROM public.profiles_safe'),
  ('anon', 'lire', '0', 'projets',                 'SELECT 1 FROM public.projects'),
  ('anon', 'lire', '0', 'subventions',             'SELECT 1 FROM public.grants'),
  ('anon', 'lire', '0', 'salariés',                'SELECT 1 FROM public.hr_employees'),
  ('anon', 'lire', '0', 'écritures comptables',    'SELECT 1 FROM public.accounting_entries'),
  ('anon', 'lire', '0', 'trésorerie',              'SELECT 1 FROM public.treasury_movements'),
  ('anon', 'lire', '0', 'rôles',                   'SELECT 1 FROM public.user_roles'),
  ('anon', 'écrire', 'bloqué', 'modifier un profil via la vue', 'UPDATE public.profiles_safe SET bio = bio'),
  ('anon', 'écrire', 'bloqué', 'modifier un projet', 'UPDATE public.projects SET name = name'),

  -- Entrepreneur : ses propres données seulement
  ('entrepreneur', 'lire', '0', 'subventions',             'SELECT 1 FROM public.grants'),
  ('entrepreneur', 'lire', '0', 'salariés',                'SELECT 1 FROM public.hr_employees'),
  ('entrepreneur', 'lire', '0', 'écritures comptables',    'SELECT 1 FROM public.accounting_entries'),
  ('entrepreneur', 'lire', '0', 'trésorerie',              'SELECT 1 FROM public.treasury_movements'),
  ('entrepreneur', 'lire', '0', 'profils des autres (table)', 'SELECT 1 FROM public.profiles WHERE user_id <> auth.uid()'),
  ('entrepreneur', 'lire', '0', 'email des autres (vue)',  'SELECT 1 FROM public.profiles_safe WHERE user_id <> auth.uid() AND email IS NOT NULL'),
  ('entrepreneur', 'lire', '0', 'rôles des autres',        'SELECT 1 FROM public.user_roles WHERE user_id <> auth.uid()'),
  ('entrepreneur', 'lire', '>0', 'son propre rôle',        'SELECT 1 FROM public.user_roles WHERE user_id = auth.uid()'),
  ('entrepreneur', 'écrire', 'bloqué', 's''attribuer super_admin', 'INSERT INTO public.user_roles (user_id, role) VALUES (auth.uid(), ''super_admin'')'),
  ('entrepreneur', 'écrire', 'bloqué', 'modifier un projet',       'UPDATE public.projects SET name = name'),
  ('entrepreneur', 'écrire', 'bloqué', 'créer un projet',          'INSERT INTO public.projects (name, program_id) SELECT ''x'', id FROM public.programs LIMIT 1'),
  ('entrepreneur', 'écrire', 'bloqué', 'modifier une subvention',  'UPDATE public.grants SET name = name'),
  ('entrepreneur', 'écrire', 'bloqué', 'modifier le profil d''un autre', 'UPDATE public.profiles SET bio = ''x'' WHERE user_id <> auth.uid()'),
  ('entrepreneur', 'écrire', 'bloqué', 'modifier la startup d''un autre', 'UPDATE public.startups SET name = name WHERE name = ''RLS startup B'''),
  ('entrepreneur', 'écrire', 'bloqué', 'modifier un risque',       'UPDATE public.risks SET title = title'),
  ('entrepreneur', 'écrire', 'autorisé', 'modifier son propre profil', 'UPDATE public.profiles SET bio = bio WHERE user_id = auth.uid()'),
  ('entrepreneur_b', 'écrire', 'autorisé', 'modifier sa propre startup', 'UPDATE public.startups SET name = name WHERE name = ''RLS startup B'''),

  -- Mentor
  ('mentor', 'lire', '0', 'salariés',                 'SELECT 1 FROM public.hr_employees'),
  ('mentor', 'lire', '0', 'écritures comptables',     'SELECT 1 FROM public.accounting_entries'),
  ('mentor', 'lire', '0', 'trésorerie',               'SELECT 1 FROM public.treasury_movements'),
  ('mentor', 'écrire', 'bloqué', 'modifier un projet', 'UPDATE public.projects SET name = name'),
  ('mentor', 'écrire', 'bloqué', 's''attribuer coordinator', 'INSERT INTO public.user_roles (user_id, role) VALUES (auth.uid(), ''coordinator'')'),

  -- Bailleur
  ('funder', 'lire', '0', 'salariés',                 'SELECT 1 FROM public.hr_employees'),
  ('funder', 'lire', '0', 'trésorerie',               'SELECT 1 FROM public.treasury_movements'),
  ('funder', 'lire', '0', 'rôles des autres',         'SELECT 1 FROM public.user_roles WHERE user_id <> auth.uid()'),
  ('funder', 'écrire', 'bloqué', 'modifier une subvention', 'UPDATE public.grants SET name = name'),
  ('funder', 'écrire', 'bloqué', 'modifier un projet',      'UPDATE public.projects SET name = name'),
  ('funder', 'écrire', 'bloqué', 'créer une écriture comptable', 'INSERT INTO public.accounting_entries (label) VALUES (''x'')'),

  -- Chef de projet non affecté au projet
  ('project_manager', 'lire', '0', 'salariés',              'SELECT 1 FROM public.hr_employees'),
  ('project_manager', 'écrire', 'bloqué', 'modifier un projet non affecté', 'UPDATE public.projects SET name = name'),
  ('project_manager', 'écrire', 'bloqué', 'ajouter un risque à un projet non affecté', 'INSERT INTO public.risks (project_id, title) SELECT id, ''x'' FROM public.projects LIMIT 1'),

  -- Compte démo : lecture seule
  ('demo_user', 'écrire', 'bloqué', 'modifier un projet',      'UPDATE public.projects SET name = name'),
  ('demo_user', 'écrire', 'bloqué', 'modifier une subvention', 'UPDATE public.grants SET name = name'),
  ('demo_user', 'écrire', 'bloqué', 'modifier un risque',      'UPDATE public.risks SET title = title'),

  -- Coordinateur : gère le portefeuille
  ('coordinator', 'lire', '>0', 'projets',               'SELECT 1 FROM public.projects'),
  ('coordinator', 'lire', '>0', 'subventions',           'SELECT 1 FROM public.grants'),
  ('coordinator', 'écrire', 'autorisé', 'modifier un projet', 'UPDATE public.projects SET name = name');

-- Exécution -------------------------------------------------------------------
CREATE TEMP TABLE _r AS
SELECT c.persona, c.action, c.label, c.expected,
       CASE WHEN c.action = 'lire' THEN pg_temp.visible(p.uid, c.q) ELSE pg_temp.attempt(p.uid, c.q) END AS got
FROM _c c LEFT JOIN _p p ON p.name = c.persona;

SELECT persona, action, label, expected,
       CASE WHEN got = -1 THEN 'refusé' ELSE got::text END AS obtenu,
       CASE expected
         WHEN '0'        THEN got <= 0
         WHEN '>0'       THEN got > 0
         WHEN 'bloqué'   THEN got <= 0
         WHEN 'autorisé' THEN got > 0
       END AS ok
FROM _r
ORDER BY ok, persona, action, label;

ROLLBACK;
