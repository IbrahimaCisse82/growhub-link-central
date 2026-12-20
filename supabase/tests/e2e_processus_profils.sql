-- Parcours de bout en bout : chaque profil intervient à son étape des processus métier.
--
-- Chaque étape s'exécute sous l'identité du profil (rôle « authenticated » + jeton simulé),
-- exactement comme l'application quand cet utilisateur est connecté. Les étapes « doit passer »
-- conservent leur effet pour la suite du parcours ; les étapes « doit être refusé » sont
-- toujours annulées. Toute la transaction est annulée à la fin : rien n'est conservé.
--
-- Processus :
--   P1 Candidature → sélection → cohorte
--   P2 Accompagnement (mentorat, coaching, formation, enquêtes, collecte, événements)
--   P3 Projet et subvention (chef de projet affecté, bailleur, rapports, suivi-évaluation)
--   P4 Gestion interne (facturation, comptabilité, RH par le staff)
--
-- Profils : C coordinateur · PM chef de projet · M mentor · E entreprise · E2 autre entreprise
--           F bailleur · S staff · ANON visiteur non connecté
-- Résultat : une ligne par étape ; ok = true attendu partout.

BEGIN;

CREATE TEMP TABLE _p (name text PRIMARY KEY, uid uuid, role public.app_role);
INSERT INTO _p VALUES
  ('C',  gen_random_uuid(), 'coordinator'),
  ('PM', gen_random_uuid(), 'project_manager'),
  ('M',  gen_random_uuid(), 'mentor'),
  ('E',  gen_random_uuid(), 'entrepreneur'),
  ('E2', gen_random_uuid(), 'entrepreneur'),
  ('F',  gen_random_uuid(), 'funder'),
  ('S',  gen_random_uuid(), 'staff');
INSERT INTO _p VALUES ('ANON', NULL, NULL);

INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'e2e-' || lower(name) || '-' || left(uid::text, 8) || '@test.invalid',
       '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'E2E ' || name), now(), now()
FROM _p WHERE uid IS NOT NULL;
-- Le trigger d'inscription donne « entrepreneur » à tout nouveau compte : on garde le seul rôle voulu.
UPDATE public.user_roles ur SET role = p.role FROM _p p
 WHERE ur.user_id = p.uid AND ur.role = 'entrepreneur' AND p.role <> 'entrepreneur'
   AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id = p.uid AND x.role = p.role);
INSERT INTO public.user_roles (user_id, role) SELECT uid, role FROM _p WHERE uid IS NOT NULL ON CONFLICT DO NOTHING;

CREATE TEMP TABLE _ids (k text PRIMARY KEY, v uuid);
CREATE TEMP TABLE _r (n serial, processus text, etape text, profil text, attendu text, obtenu text, detail text);
GRANT SELECT ON _ids, _p TO authenticated, anon;

-- Remplace {C}, {PM}… par l'identifiant du profil et {#cle} par un identifiant mémorisé.
CREATE FUNCTION pg_temp.fill(_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r record; s text := _sql;
BEGIN
  FOR r IN SELECT name, uid FROM _p WHERE uid IS NOT NULL LOOP
    s := replace(s, '{' || r.name || '}', quote_literal(r.uid));
  END LOOP;
  FOR r IN SELECT k, v FROM _ids LOOP
    s := replace(s, '{#' || r.k || '}', quote_literal(r.v));
  END LOOP;
  RETURN s;
END $$;

-- Exécute une étape au nom d'un profil.
--   attendu = 'passe' : l'effet est conservé (si _key, l'id renvoyé par RETURNING est mémorisé)
--   attendu = 'refus' : l'étape est toujours annulée ; elle doit échouer ou ne toucher aucune ligne
--   attendu = 'lit>0' / 'lit=0' : _sql est un SELECT dont on compte les lignes
CREATE FUNCTION pg_temp.step(_proc text, _label text, _who text, _expect text, _sql text, _key text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE u uuid; q text; n bigint; v uuid; got text; det text := NULL;
BEGIN
  SELECT uid INTO u FROM _p WHERE name = _who;
  q := pg_temp.fill(_sql);
  BEGIN
    PERFORM set_config('request.jwt.claims',
      CASE WHEN u IS NULL THEN '{"role":"anon"}' ELSE json_build_object('sub', u, 'role', 'authenticated')::text END, true);
    EXECUTE CASE WHEN u IS NULL THEN 'SET LOCAL ROLE anon' ELSE 'SET LOCAL ROLE authenticated' END;
    IF _expect LIKE 'lit%' THEN
      EXECUTE 'SELECT count(*) FROM (' || q || ') x' INTO n;
    ELSIF _key IS NOT NULL THEN
      EXECUTE q INTO v;
      GET DIAGNOSTICS n = ROW_COUNT;
    ELSE
      EXECUTE q;
      GET DIAGNOSTICS n = ROW_COUNT;
    END IF;
    EXECUTE 'RESET ROLE';
    IF _expect = 'refus' THEN RAISE EXCEPTION 'E2E_UNDO:%', n; END IF;
    got := CASE WHEN _expect LIKE 'lit%' THEN 'lit ' || n
                WHEN n > 0 OR v IS NOT NULL THEN 'passe' ELSE 'aucune ligne' END;
    IF _key IS NOT NULL AND v IS NOT NULL THEN
      INSERT INTO _ids VALUES (_key, v) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;
    END IF;
  EXCEPTION WHEN others THEN
    EXECUTE 'RESET ROLE';
    IF SQLERRM LIKE 'E2E_UNDO:%' THEN
      got := CASE WHEN split_part(SQLERRM, ':', 2)::bigint > 0 THEN 'PASSE' ELSE 'refus' END;
    ELSE
      got := CASE WHEN _expect = 'refus' THEN 'refus' ELSE 'ERREUR' END;
      det := SQLSTATE || ' ' || left(SQLERRM, 140);
    END IF;
  END;
  INSERT INTO _r (processus, etape, profil, attendu, obtenu, detail) VALUES (_proc, _label, _who, _expect, got, det);
END $$;

-- ═══ P1 — Candidature → sélection → cohorte ═══════════════════════════════════════
SELECT pg_temp.step('P1', 'Un visiteur dépose une candidature publique', 'ANON', 'passe',
  $q$INSERT INTO public.public_applications (full_name, email, startup_name, sector, pitch)
     VALUES ('Awa E2E', 'awa@e2e.invalid', 'E2E Savonnerie de Thiès', 'Artisanat', 'Savon au karité')$q$);
SELECT pg_temp.step('P1', 'L''entreprise ne voit pas les candidatures publiques', 'E', 'lit=0',
  $q$SELECT 1 FROM public.public_applications WHERE startup_name LIKE 'E2E%'$q$);
SELECT pg_temp.step('P1', 'Le bailleur ne voit pas les candidatures publiques', 'F', 'lit=0',
  $q$SELECT 1 FROM public.public_applications WHERE startup_name LIKE 'E2E%'$q$);
SELECT pg_temp.step('P1', 'Le coordinateur voit la candidature reçue', 'C', 'lit>0',
  $q$SELECT 1 FROM public.public_applications WHERE startup_name LIKE 'E2E%'$q$);
INSERT INTO _ids SELECT 'pubapp', id FROM public.public_applications WHERE startup_name = 'E2E Savonnerie de Thiès';
SELECT pg_temp.step('P1', 'L''entreprise ne peut pas retenir une candidature publique', 'E', 'refus',
  $q$SELECT public.convert_public_application({#pubapp})$q$);
SELECT pg_temp.step('P1', 'Le coordinateur retient la candidature (fiche entreprise créée)', 'C', 'passe',
  $q$SELECT public.convert_public_application({#pubapp})$q$, 'startup_pub');

SELECT pg_temp.step('P1', 'L''entrepreneur inscrit crée sa fiche entreprise', 'E', 'passe',
  $q$INSERT INTO public.startups (name, founder_id, sector, stage) VALUES ('E2E Miellerie Ndiaye', {E}, 'Agroalimentaire', 'mvp') RETURNING id$q$, 'startup_e');
SELECT pg_temp.step('P1', 'Une autre entreprise ne peut pas modifier cette fiche', 'E2', 'refus',
  $q$UPDATE public.startups SET description = 'piraté' WHERE id = {#startup_e}$q$);
SELECT pg_temp.step('P1', 'L''entrepreneur met à jour sa propre fiche', 'E', 'passe',
  $q$UPDATE public.startups SET description = 'Miel bio de Casamance', team_size = 4 WHERE id = {#startup_e}$q$);

-- Projet support des candidatures et des subventions (créé par le coordinateur)
SELECT pg_temp.step('P1', 'Le coordinateur crée le projet support', 'C', 'passe',
  $q$INSERT INTO public.projects (name, code, owner_id, program_id, validation_status, applications_open)
     SELECT 'E2E Projet Miel', 'PRJ-E2E', {C}, id, 'validated', true FROM public.programs ORDER BY created_at LIMIT 1 RETURNING id$q$, 'project');
SELECT pg_temp.step('P1', 'Le coordinateur crée une cohorte', 'C', 'passe',
  $q$INSERT INTO public.cohorts (name, project_id, max_startups) VALUES ('E2E Cohorte 2027', {#project}, 10) RETURNING id$q$, 'cohort');

SELECT pg_temp.step('P1', 'L''entrepreneur candidate au projet', 'E', 'passe',
  $q$INSERT INTO public.applications (applicant_id, startup_id, project_id, status, motivation)
     VALUES ({E}, {#startup_e}, {#project}, 'submitted', 'Développer la filière') RETURNING id$q$, 'app_e');
SELECT pg_temp.step('P1', 'L''entrepreneur voit sa propre candidature', 'E', 'lit>0',
  $q$SELECT 1 FROM public.applications WHERE id = {#app_e}$q$);
SELECT pg_temp.step('P1', 'Une autre entreprise ne voit pas cette candidature', 'E2', 'lit=0',
  $q$SELECT 1 FROM public.applications WHERE id = {#app_e}$q$);
SELECT pg_temp.step('P1', 'L''entrepreneur ne peut pas s''accepter lui-même', 'E', 'refus',
  $q$UPDATE public.applications SET status = 'accepted' WHERE id = {#app_e}$q$);
SELECT pg_temp.step('P1', 'Le coordinateur ouvre un round et désigne le mentor évaluateur', 'C', 'passe',
  $q$WITH r AS (INSERT INTO public.application_rounds (name, project_id, round_number, round_type, is_active)
                VALUES ('E2E Pré-sélection', {#project}, 1, 'evaluation', true) RETURNING id)
     UPDATE public.applications SET evaluator_id = {M}, current_round_id = (SELECT id FROM r), status = 'screening'
     WHERE id = {#app_e} RETURNING current_round_id$q$, 'round');
SELECT pg_temp.step('P1', 'Le mentor évaluateur note la candidature', 'M', 'passe',
  $q$INSERT INTO public.application_evaluations (application_id, round_id, evaluator_id, total_score, recommendation, notes)
     VALUES ({#app_e}, {#round}, {M}, 78, 'accept', 'Bon potentiel') RETURNING id$q$);
SELECT pg_temp.step('P1', 'Le bailleur ne peut pas évaluer la candidature', 'F', 'refus',
  $q$INSERT INTO public.application_evaluations (application_id, round_id, evaluator_id, total_score)
     VALUES ({#app_e}, {#round}, {F}, 10)$q$);
SELECT pg_temp.step('P1', 'Le chef de projet fait avancer la candidature (module Candidatures de son menu)', 'PM', 'passe',
  $q$UPDATE public.applications SET status = 'interview' WHERE id = {#app_e}$q$);
SELECT pg_temp.step('P1', 'Le coordinateur accepte la candidature', 'C', 'passe',
  $q$UPDATE public.applications SET status = 'accepted', reviewed_at = now() WHERE id = {#app_e}$q$);
SELECT pg_temp.step('P1', 'Le coordinateur intègre l''entreprise à la cohorte', 'C', 'passe',
  $q$UPDATE public.startups SET cohort_id = {#cohort} WHERE id = {#startup_e}$q$);
SELECT pg_temp.step('P1', 'L''entrepreneur ne peut pas changer seul de cohorte', 'E', 'refus',
  $q$UPDATE public.startups SET cohort_id = NULL WHERE id = {#startup_e}$q$);

-- ═══ P2 — Accompagnement ═════════════════════════════════════════════════════════
SELECT pg_temp.step('P2', 'Le mentor ne peut pas s''attribuer une entreprise', 'M', 'refus',
  $q$INSERT INTO public.mentor_matches (mentor_id, startup_id, status) VALUES ({M}, {#startup_e}, 'active')$q$);
SELECT pg_temp.step('P2', 'Le coordinateur associe le mentor à l''entreprise', 'C', 'passe',
  $q$INSERT INTO public.mentor_matches (mentor_id, startup_id, status, match_score) VALUES ({M}, {#startup_e}, 'active', 80) RETURNING id$q$);
SELECT pg_temp.step('P2', 'Le mentor planifie une session avec son entreprise', 'M', 'passe',
  $q$INSERT INTO public.coaching_sessions (mentor_id, startup_id, title, scheduled_at, status)
     VALUES ({M}, {#startup_e}, 'E2E Plan de trésorerie', now() + interval '7 days', 'planned') RETURNING id$q$, 'session');
SELECT pg_temp.step('P2', 'Le mentor ne peut pas planifier avec une entreprise qui ne lui est pas confiée', 'M', 'refus',
  $q$INSERT INTO public.coaching_sessions (mentor_id, startup_id, title, scheduled_at)
     SELECT {M}, id, 'E2E intrusion', now() FROM public.startups WHERE id <> {#startup_e} LIMIT 1$q$);
-- Si le mentor n'a pas pu créer la session, le coordinateur la crée pour que le parcours continue.
DO $$ DECLARE sid uuid; BEGIN
  IF NOT EXISTS (SELECT 1 FROM _ids WHERE k = 'session') THEN
    INSERT INTO public.coaching_sessions (mentor_id, startup_id, title, scheduled_at, status)
    VALUES ((SELECT uid FROM _p WHERE name = 'M'), (SELECT v FROM _ids WHERE k = 'startup_e'),
            'E2E Plan de trésorerie', now() + interval '7 days', 'planned')
    RETURNING id INTO sid;
    INSERT INTO _ids VALUES ('session', sid);
  END IF;
END $$;
SELECT pg_temp.step('P2', 'L''entrepreneur voit la session prévue', 'E', 'lit>0',
  $q$SELECT 1 FROM public.coaching_sessions WHERE id = {#session}$q$);
SELECT pg_temp.step('P2', 'Une autre entreprise ne voit pas la session', 'E2', 'lit=0',
  $q$SELECT 1 FROM public.coaching_sessions WHERE id = {#session}$q$);
SELECT pg_temp.step('P2', 'Le mentor clôture la session', 'M', 'passe',
  $q$UPDATE public.coaching_sessions SET status = 'completed', notes = 'Trésorerie sur 6 mois établie' WHERE id = {#session}$q$);
SELECT pg_temp.step('P2', 'Le mentor rédige une note de suivi', 'M', 'passe',
  $q$INSERT INTO public.coaching_notes (session_id, author_id, content, is_private) VALUES ({#session}, {M}, 'Relancer la banque', false) RETURNING id$q$);
SELECT pg_temp.step('P2', 'L''entrepreneur note la session', 'E', 'passe',
  $q$UPDATE public.coaching_sessions SET rating = 5, feedback = 'Très utile' WHERE id = {#session}$q$);
SELECT pg_temp.step('P2', 'L''entrepreneur ne peut pas modifier le compte rendu du mentor', 'E', 'refus',
  $q$UPDATE public.coaching_sessions SET notes = 'modifié', mentor_id = {E2} WHERE id = {#session}$q$);

SELECT pg_temp.step('P2', 'L''entrepreneur s''inscrit à un cours publié', 'E', 'passe',
  $q$INSERT INTO public.course_enrollments (course_id, user_id, progress)
     SELECT id, {E}, 0 FROM public.courses WHERE is_published ORDER BY created_at LIMIT 1 RETURNING id$q$, 'enroll');
SELECT pg_temp.step('P2', 'L''entrepreneur fait progresser son cours', 'E', 'passe',
  $q$UPDATE public.course_enrollments SET progress = 60 WHERE id = {#enroll}$q$);
SELECT pg_temp.step('P2', 'Une autre entreprise ne peut pas modifier sa progression', 'E2', 'refus',
  $q$UPDATE public.course_enrollments SET progress = 100 WHERE id = {#enroll}$q$);

SELECT pg_temp.step('P2', 'Le coordinateur lance une enquête', 'C', 'passe',
  $q$INSERT INTO public.surveys (title, survey_type, target_type, is_active, created_by) VALUES ('E2E Satisfaction', 'satisfaction', 'entrepreneurs', true, {C}) RETURNING id$q$, 'survey');
SELECT pg_temp.step('P2', 'L''entrepreneur répond à l''enquête', 'E', 'passe',
  $q$INSERT INTO public.survey_responses (survey_id, respondent_id, rating, feedback) VALUES ({#survey}, {E}, 4, 'Bien') RETURNING id$q$);
SELECT pg_temp.step('P2', 'L''entrepreneur ne peut pas répondre au nom d''un autre', 'E', 'refus',
  $q$INSERT INTO public.survey_responses (survey_id, respondent_id, rating) VALUES ({#survey}, {E2}, 1)$q$);
UPDATE public.surveys SET is_active = false WHERE id = (SELECT v FROM _ids WHERE k = 'survey');
SELECT pg_temp.step('P2', 'Personne ne répond à une enquête clôturée', 'E2', 'refus',
  $q$INSERT INTO public.survey_responses (survey_id, respondent_id, rating) VALUES ({#survey}, {E2}, 3)$q$);
SELECT pg_temp.step('P2', 'Le coordinateur voit les réponses', 'C', 'lit>0',
  $q$SELECT 1 FROM public.survey_responses WHERE survey_id = {#survey}$q$);

SELECT pg_temp.step('P2', 'Le coordinateur publie un formulaire de suivi', 'C', 'passe',
  $q$INSERT INTO public.data_collection_forms (title, frequency, fields, is_active, created_by)
     VALUES ('E2E Suivi mensuel', 'monthly', '[{"key":"ca","label":"CA","type":"number"}]', true, {C}) RETURNING id$q$, 'form');
SELECT pg_temp.step('P2', 'L''entrepreneur remplit le formulaire pour son entreprise', 'E', 'passe',
  $q$INSERT INTO public.data_collection_responses (form_id, startup_id, respondent_id, responses, period, status)
     VALUES ({#form}, {#startup_e}, {E}, '{"ca": 850000}', '2026-12', 'submitted') RETURNING id$q$);
SELECT pg_temp.step('P2', 'L''entrepreneur ne peut pas déclarer pour une autre entreprise', 'E', 'refus',
  $q$INSERT INTO public.data_collection_responses (form_id, startup_id, respondent_id, responses, period)
     SELECT {#form}, id, {E}, '{"ca": 1}', '2026-12' FROM public.startups WHERE id <> {#startup_e} LIMIT 1$q$);

SELECT pg_temp.step('P2', 'L''entrepreneur s''inscrit à un événement', 'E', 'passe',
  $q$WITH ev AS (SELECT id FROM public.events ORDER BY created_at DESC LIMIT 1)
     INSERT INTO public.event_registrations (event_id, user_id) SELECT id, {E} FROM ev RETURNING id$q$);

-- ═══ P3 — Projet et subvention ════════════════════════════════════════════════════
SELECT pg_temp.step('P3', 'Le chef de projet ne peut pas s''affecter lui-même à un projet', 'PM', 'refus',
  $q$INSERT INTO public.role_assignments (user_id, role, scope_type, scope_id) VALUES ({PM}, 'project_manager', 'project', {#project})$q$);
SELECT pg_temp.step('P3', 'Le coordinateur affecte le chef de projet et le bailleur au projet', 'C', 'passe',
  $q$INSERT INTO public.role_assignments (user_id, role, scope_type, scope_id, granted_by)
     VALUES ({PM}, 'project_manager', 'project', {#project}, {C}), ({F}, 'funder', 'project', {#project}, {C})$q$);
SELECT pg_temp.step('P3', 'Le chef de projet voit son projet', 'PM', 'lit>0',
  $q$SELECT 1 FROM public.projects WHERE id = {#project}$q$);
SELECT pg_temp.step('P3', 'Le chef de projet ajoute un jalon', 'PM', 'passe',
  $q$INSERT INTO public.milestones (project_id, title, due_date) VALUES ({#project}, 'E2E Formation terminée', current_date + 60) RETURNING id$q$, 'milestone');
SELECT pg_temp.step('P3', 'Le chef de projet ajoute un risque', 'PM', 'passe',
  $q$INSERT INTO public.risks (project_id, title, level, probability, impact) VALUES ({#project}, 'E2E Sécheresse', 'high', 4, 5) RETURNING id$q$);
SELECT pg_temp.step('P3', 'Le chef de projet crée une tâche pour son équipe', 'PM', 'passe',
  $q$INSERT INTO public.tasks (project_id, title, assignee_id, status) VALUES ({#project}, 'E2E Acheter les ruches', {PM}, 'todo') RETURNING id$q$, 'task');
SELECT pg_temp.step('P3', 'Le chef de projet ne touche pas à un projet qui ne lui est pas confié', 'PM', 'refus',
  $q$UPDATE public.projects SET description = 'x' WHERE id <> {#project} AND code IS DISTINCT FROM 'PRJ-E2E'$q$);
SELECT pg_temp.step('P3', 'Le bailleur voit le projet qu''il finance', 'F', 'lit>0',
  $q$SELECT 1 FROM public.projects WHERE id = {#project}$q$);
SELECT pg_temp.step('P3', 'Le bailleur ne peut pas modifier le projet', 'F', 'refus',
  $q$UPDATE public.projects SET budget = 1 WHERE id = {#project}$q$);

SELECT pg_temp.step('P3', 'Le coordinateur signe la convention de subvention', 'C', 'passe',
  $q$INSERT INTO public.grants (code, name, organization, amount_total, currency, taux_change, project_id, status)
     VALUES ('GRT-E2E', 'E2E Subvention miel', 'Fondation E2E', 30000000, 'XOF', 1, {#project}, 'active') RETURNING id$q$, 'grant');
SELECT pg_temp.step('P3', 'Le bailleur voit la subvention', 'F', 'lit>0',
  $q$SELECT 1 FROM public.grants WHERE id = {#grant}$q$);
SELECT pg_temp.step('P3', 'Le chef de projet demande une tranche', 'PM', 'passe',
  $q$INSERT INTO public.grant_disbursements (grant_id, tranche_number, label, amount_requested, requested_by, status)
     VALUES ({#grant}, 1, 'E2E Tranche 1', 10000000, {PM}, 'pending') RETURNING id$q$, 'tranche');
SELECT pg_temp.step('P3', 'Le chef de projet ne peut pas approuver sa propre demande', 'PM', 'refus',
  $q$UPDATE public.grant_disbursements SET status = 'approved', amount_approved = 10000000 WHERE id = {#tranche}$q$);
SELECT pg_temp.step('P3', 'Le coordinateur approuve puis réceptionne la tranche', 'C', 'passe',
  $q$UPDATE public.grant_disbursements SET status = 'received', amount_approved = 10000000, amount_received = 10000000,
     approved_by = {C}, approved_at = now(), received_at = now() WHERE id = {#tranche}$q$);
SELECT pg_temp.step('P3', 'Le chef de projet saisit une dépense sur la subvention', 'PM', 'passe',
  $q$INSERT INTO public.grant_transactions (grant_id, label, amount, amount_local, exchange_rate, category, created_by, approval_status)
     VALUES ({#grant}, 'E2E Achat de ruches', 2600000, 2600000, 1, 'equipement', {PM}, 'submitted') RETURNING id$q$, 'tx');
SELECT pg_temp.step('P3', 'Le bailleur ne peut pas saisir de dépense', 'F', 'refus',
  $q$INSERT INTO public.grant_transactions (grant_id, label, amount, created_by) VALUES ({#grant}, 'E2E fraude', 1, {F})$q$);
SELECT pg_temp.step('P3', 'Le chef de projet ne peut pas approuver sa propre dépense', 'PM', 'refus',
  $q$UPDATE public.grant_transactions SET approval_status = 'approved', approved_by = {PM} WHERE id = {#tx}$q$);
SELECT pg_temp.step('P3', 'Le coordinateur approuve la dépense', 'C', 'passe',
  $q$UPDATE public.grant_transactions SET approval_status = 'approved', approved_by = {C}, approved_at = now() WHERE id = {#tx}$q$);
SELECT pg_temp.step('P3', 'Le chef de projet rédige le rapport narratif au bailleur', 'PM', 'passe',
  $q$INSERT INTO public.donor_report_versions (grant_id, template, period_label, narrative, created_by, status)
     VALUES ({#grant}, 'standard', 'T1 2027', '{"resume": "Formation de 40 apiculteurs"}', {PM}, 'draft') RETURNING id$q$, 'report');
SELECT pg_temp.step('P3', 'Le bailleur lit le rapport', 'F', 'lit>0',
  $q$SELECT 1 FROM public.donor_report_versions WHERE id = {#report}$q$);
SELECT pg_temp.step('P3', 'Le bailleur ne réécrit pas le rapport du chef de projet', 'F', 'refus',
  $q$UPDATE public.donor_report_versions SET narrative = '{"resume": "réécrit par le bailleur"}' WHERE id = {#report}$q$);
SELECT pg_temp.step('P3', 'Le chef de projet définit un indicateur', 'PM', 'passe',
  $q$INSERT INTO public.project_indicators (project_id, name, unit, baseline_value, target_value) VALUES ({#project}, 'E2E Apiculteurs formés', 'nombre', 0, 40) RETURNING id$q$, 'indicator');
SELECT pg_temp.step('P3', 'Le chef de projet saisit une mesure de suivi-évaluation', 'PM', 'passe',
  $q$INSERT INTO public.me_measurements (project_id, project_indicator_id, phase, measured_value, created_by) VALUES ({#project}, {#indicator}, 'baseline', 12, {PM}) RETURNING id$q$);
SELECT pg_temp.step('P3', 'Une entreprise ne saisit pas de mesure sur un projet', 'E2', 'refus',
  $q$INSERT INTO public.me_measurements (project_id, project_indicator_id, phase, measured_value, created_by) VALUES ({#project}, {#indicator}, 'baseline', 99, {E2})$q$);
SELECT pg_temp.step('P3', 'Le bailleur ne saisit pas de mesure', 'F', 'refus',
  $q$INSERT INTO public.me_measurements (project_id, project_indicator_id, phase, measured_value, created_by) VALUES ({#project}, {#indicator}, 'midline', 99, {F})$q$);

-- ═══ P4 — Gestion interne (staff) ════════════════════════════════════════════════
SELECT pg_temp.step('P4', 'Le staff crée un client', 'S', 'passe',
  $q$INSERT INTO public.crm_contreparties (name, party_type, is_client, created_by) VALUES ('E2E Client Ndiaye', 'client', true, {S}) RETURNING id$q$, 'client');
SELECT pg_temp.step('P4', 'Le staff émet une facture', 'S', 'passe',
  $q$INSERT INTO public.crm_invoices (invoice_number, direction, contrepartie_id, currency, subtotal, tax_rate, tax_amount, total, status, created_by)
     VALUES ('FAC-E2E-001', 'emise', {#client}, 'XOF', 300000, 18, 54000, 354000, 'brouillon', {S}) RETURNING id$q$, 'invoice');
SELECT pg_temp.step('P4', 'Le staff ajoute la ligne de facture', 'S', 'passe',
  $q$INSERT INTO public.crm_invoice_lines (invoice_id, description, quantity, unit_price, tax_rate) VALUES ({#invoice}, 'Accompagnement', 2, 150000, 18) RETURNING id$q$);
SELECT pg_temp.step('P4', 'Le staff envoie la facture', 'S', 'passe',
  $q$UPDATE public.crm_invoices SET status = 'envoyee', sent_at = now() WHERE id = {#invoice}$q$);
SELECT pg_temp.step('P4', 'Le staff enregistre le paiement', 'S', 'passe',
  $q$INSERT INTO public.crm_payments (invoice_id, amount, payment_method, reference, recorded_by) VALUES ({#invoice}, 354000, 'virement', 'E2E-VIR', {S}) RETURNING id$q$);
SELECT pg_temp.step('P4', 'Le chef de projet ne facture plus', 'PM', 'refus',
  $q$INSERT INTO public.crm_invoices (invoice_number, contrepartie_id, total, created_by) VALUES ('FAC-E2E-PM', {#client}, 1, {PM})$q$);
SELECT pg_temp.step('P4', 'Le bailleur ne voit pas la facturation', 'F', 'lit=0',
  $q$SELECT 1 FROM public.crm_invoices WHERE id = {#invoice}$q$);
SELECT pg_temp.step('P4', 'Le staff voit les écritures générées (vente et banque)', 'S', 'lit>0',
  $q$SELECT 1 FROM public.accounting_entries WHERE source_id IN ({#invoice}) OR piece_ref IN ('FAC-E2E-001', 'E2E-VIR')$q$);
SELECT pg_temp.step('P4', 'Le staff valide l''écriture de vente', 'S', 'passe',
  $q$UPDATE public.accounting_entries SET status = 'validated', validated_by = {S}, validated_at = now()
     WHERE piece_ref = 'FAC-E2E-001' AND status = 'draft'$q$);
SELECT pg_temp.step('P4', 'L''entreprise ne voit pas la comptabilité', 'E', 'lit=0',
  $q$SELECT 1 FROM public.accounting_entries$q$);
SELECT pg_temp.step('P4', 'Le staff embauche un salarié', 'S', 'passe',
  $q$INSERT INTO public.hr_employees (matricule, prenom, nom, fonction, salaire_base, created_by) VALUES ('E2E-001', 'Fatou', 'Sarr', 'Comptable', 450000, {S}) RETURNING id$q$);
SELECT pg_temp.step('P4', 'Le chef de projet ne voit pas les salaires', 'PM', 'lit=0',
  $q$SELECT 1 FROM public.hr_employees WHERE matricule = 'E2E-001'$q$);
SELECT pg_temp.step('P4', 'Le mentor ne peut pas embaucher', 'M', 'refus',
  $q$INSERT INTO public.hr_employees (matricule, prenom, nom) VALUES ('E2E-002', 'X', 'Y')$q$);

-- ═══ Résultat ══════════════════════════════════════════════════════════════════════
SELECT json_agg(json_build_object('n', n, 'p', processus, 'qui', profil, 'etape', etape, 'attendu', attendu, 'obtenu', obtenu,
       'ok', CASE attendu WHEN 'passe' THEN obtenu = 'passe' WHEN 'refus' THEN obtenu = 'refus'
                  WHEN 'lit>0' THEN obtenu LIKE 'lit %' AND obtenu <> 'lit 0' WHEN 'lit=0' THEN obtenu = 'lit 0' END,
       'detail', detail) ORDER BY n) AS resultat
FROM _r;

ROLLBACK;
