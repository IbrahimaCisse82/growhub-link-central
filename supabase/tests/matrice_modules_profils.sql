-- Matrice module × profil : pour chaque module, ce que chaque profil peut écrire ou non.
-- Complète e2e_processus_profils.sql (processus de bout en bout) sur les modules restants.
-- Même mécanique : chaque étape s'exécute sous l'identité du profil ; tout est annulé à la fin.
-- Profils : C coordinateur · PM chef de projet · M mentor · E entreprise · E2 autre entreprise
--           F bailleur · S staff · ANON visiteur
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

-- ═══ Mise en place (coordinateur, entrepreneur) ═══════════════════════════════════
SELECT pg_temp.step('SETUP', 'Portefeuille', 'C', 'passe',
  $q$INSERT INTO public.portfolios (code, name, owner_id) VALUES ('PTF-MX0', 'MX Portefeuille socle', {C}) RETURNING id$q$, 'portfolio');
SELECT pg_temp.step('SETUP', 'Programme', 'C', 'passe',
  $q$INSERT INTO public.programs (code, name, portfolio_id) VALUES ('PRG-MX', 'MX Programme', {#portfolio}) RETURNING id$q$, 'program');
SELECT pg_temp.step('SETUP', 'Projet', 'C', 'passe',
  $q$INSERT INTO public.projects (name, code, owner_id, program_id, validation_status) VALUES ('MX Projet', 'PRJ-MX', {C}, {#program}, 'validated') RETURNING id$q$, 'project');
SELECT pg_temp.step('SETUP', 'Affectation chef de projet et bailleur', 'C', 'passe',
  $q$INSERT INTO public.role_assignments (user_id, role, scope_type, scope_id, granted_by) VALUES ({PM}, 'project_manager', 'project', {#project}, {C}), ({F}, 'funder', 'project', {#project}, {C})$q$);
SELECT pg_temp.step('SETUP', 'Subvention', 'C', 'passe',
  $q$INSERT INTO public.grants (code, name, organization, amount_total, currency, taux_change, project_id, status) VALUES ('GRT-MX', 'MX Subvention', 'Fondation MX', 1000000, 'XOF', 1, {#project}, 'active') RETURNING id$q$, 'grant');
SELECT pg_temp.step('SETUP', 'Fiche entreprise E', 'E', 'passe',
  $q$INSERT INTO public.startups (name, founder_id) VALUES ('MX Entreprise', {E}) RETURNING id$q$, 'startup_e');
SELECT pg_temp.step('SETUP', 'Profil mentor M', 'M', 'passe',
  $q$INSERT INTO public.mentor_profiles (user_id, bio) VALUES ({M}, 'MX mentor') RETURNING id$q$, 'mentor_profile');
SELECT pg_temp.step('SETUP', 'Événement', 'C', 'passe',
  $q$INSERT INTO public.events (title, start_at) VALUES ('MX Atelier', now() + interval '10 days') RETURNING id$q$, 'event');
SELECT pg_temp.step('SETUP', 'Fournisseur', 'S', 'passe',
  $q$INSERT INTO public.crm_contreparties (name, party_type, is_supplier, created_by) VALUES ('MX Fournisseur', 'fournisseur', true, {S}) RETURNING id$q$, 'supplier');

SELECT pg_temp.step('SETUP', 'Autre projet, sans affectation', 'C', 'passe',
  $q$INSERT INTO public.projects (name, code, owner_id, program_id, validation_status) VALUES ('MX Autre projet', 'PRJ-MX2', {C}, {#program}, 'validated') RETURNING id$q$, 'project_other');
SELECT pg_temp.step('SETUP', 'Subvention de l''autre projet', 'C', 'passe',
  $q$INSERT INTO public.grants (code, name, organization, amount_total, currency, taux_change, project_id, status) VALUES ('GRT-MX2', 'MX Autre subvention', 'Fondation MX', 1000000, 'XOF', 1, {#project_other}, 'active') RETURNING id$q$, 'grant_other');

-- ═══ Cloisonnement entre projets (rôle global ≠ affectation) ══════════════════════
SELECT pg_temp.step('Cloisonnement', 'Le bailleur ne voit pas la subvention d''un autre projet', 'F', 'lit=0',
  $q$SELECT 1 FROM public.grants WHERE id = {#grant_other}$q$);
SELECT pg_temp.step('Cloisonnement', 'Le chef de projet ne voit pas la subvention d''un projet non confié', 'PM', 'lit=0',
  $q$SELECT 1 FROM public.grants WHERE id = {#grant_other}$q$);
SELECT pg_temp.step('Cloisonnement', 'Le chef de projet voit la subvention de son projet', 'PM', 'lit>0',
  $q$SELECT 1 FROM public.grants WHERE id = {#grant}$q$);
SELECT pg_temp.step('Cloisonnement', 'Le chef de projet ne planifie pas sur un projet non confié', 'PM', 'refus',
  $q$INSERT INTO public.project_plan_tasks (project_id, title) VALUES ({#project_other}, 'intrusion')$q$);
SELECT pg_temp.step('Cloisonnement', 'Le chef de projet ne crée pas d''activité sur un projet non confié', 'PM', 'refus',
  $q$INSERT INTO public.project_activities (project_id, title) VALUES ({#project_other}, 'intrusion')$q$);

-- ═══ Portefeuilles et programmes : équipe du programme ═══════════════════════════
SELECT pg_temp.step('Portefeuilles', 'Le coordinateur crée un portefeuille', 'C', 'passe',
  $q$INSERT INTO public.portfolios (code, name, owner_id) VALUES ('PTF-MX', 'MX Portefeuille', {C}) RETURNING id$q$);
SELECT pg_temp.step('Portefeuilles', 'Le chef de projet ne crée pas de portefeuille', 'PM', 'refus',
  $q$INSERT INTO public.portfolios (code, name, owner_id) VALUES ('PTF-MX2', 'X', {PM})$q$);
SELECT pg_temp.step('Portefeuilles', 'Le bailleur ne crée pas de portefeuille', 'F', 'refus',
  $q$INSERT INTO public.portfolios (code, name, owner_id) VALUES ('PTF-MX3', 'X', {F})$q$);
SELECT pg_temp.step('Programmes', 'Le chef de projet ne crée pas de programme', 'PM', 'refus',
  $q$INSERT INTO public.programs (code, name, portfolio_id) VALUES ('PRG-X', 'X', {#portfolio})$q$);
SELECT pg_temp.step('Programmes', 'Le chef de projet ne modifie pas le programme', 'PM', 'refus',
  $q$UPDATE public.programs SET name = 'piraté' WHERE id = {#program}$q$);
SELECT pg_temp.step('Programmes', 'Le bailleur voit le programme du projet qu''il finance', 'F', 'lit>0',
  $q$SELECT 1 FROM public.programs WHERE id = {#program}$q$);
SELECT pg_temp.step('Programmes', 'Une entreprise ne voit pas ce programme', 'E2', 'lit=0',
  $q$SELECT 1 FROM public.programs WHERE id = {#program}$q$);

-- ═══ Projet : travail courant du chef de projet affecté ═══════════════════════════
SELECT pg_temp.step('Risques', 'Le chef de projet ajoute un risque', 'PM', 'passe',
  $q$INSERT INTO public.risks (project_id, title) VALUES ({#project}, 'MX risque') RETURNING id$q$);
SELECT pg_temp.step('Risques', 'Le bailleur n''ajoute pas de risque', 'F', 'refus',
  $q$INSERT INTO public.risks (project_id, title) VALUES ({#project}, 'X')$q$);
SELECT pg_temp.step('Tâches', 'Le chef de projet crée une tâche pour un membre de l''équipe', 'PM', 'passe',
  $q$INSERT INTO public.tasks (project_id, title, assignee_id) VALUES ({#project}, 'MX tâche', {S}) RETURNING id$q$);
SELECT pg_temp.step('Tâches', 'Le bailleur ne crée pas de tâche sur le projet', 'F', 'refus',
  $q$INSERT INTO public.tasks (project_id, title, assignee_id) VALUES ({#project}, 'X', {S})$q$);
SELECT pg_temp.step('Budget', 'Le chef de projet ajoute une ligne budgétaire', 'PM', 'passe',
  $q$INSERT INTO public.project_budget_lines (project_id, category, label) VALUES ({#project}, 'Equipement', 'MX ruches') RETURNING id$q$);
SELECT pg_temp.step('Budget', 'Le bailleur n''ajoute pas de ligne budgétaire', 'F', 'refus',
  $q$INSERT INTO public.project_budget_lines (project_id, category, label) VALUES ({#project}, 'X', 'X')$q$);
SELECT pg_temp.step('Théorie du changement', 'Le chef de projet rédige la théorie du changement', 'PM', 'passe',
  $q$INSERT INTO public.theory_of_change (project_id) VALUES ({#project}) RETURNING id$q$);
SELECT pg_temp.step('Théorie du changement', 'Une entreprise n''y touche pas', 'E', 'refus',
  $q$INSERT INTO public.theory_of_change (project_id) VALUES ({#project})$q$);
SELECT pg_temp.step('Impact ODD', 'Le chef de projet définit un indicateur ODD', 'PM', 'passe',
  $q$INSERT INTO public.impact_indicators (project_id, sdg_number, indicator_name) VALUES ({#project}, 8, 'MX emplois') RETURNING id$q$);
SELECT pg_temp.step('Impact ODD', 'Le bailleur ne définit pas d''indicateur ODD', 'F', 'refus',
  $q$INSERT INTO public.impact_indicators (project_id, sdg_number, indicator_name) VALUES ({#project}, 8, 'X')$q$);

-- ═══ Subvention : opérations du chef de projet, pilotage par l'équipe ═════════════
SELECT pg_temp.step('Subventions', 'Le chef de projet dépose un document', 'PM', 'passe',
  $q$INSERT INTO public.grant_documents (grant_id, title, uploaded_by) VALUES ({#grant}, 'MX convention', {PM}) RETURNING id$q$);
SELECT pg_temp.step('Subventions', 'Le bailleur ne dépose pas de document', 'F', 'refus',
  $q$INSERT INTO public.grant_documents (grant_id, title, uploaded_by) VALUES ({#grant}, 'X', {F})$q$);
SELECT pg_temp.step('Subventions', 'Une entreprise ne dépose pas de document', 'E', 'refus',
  $q$INSERT INTO public.grant_documents (grant_id, title, uploaded_by) VALUES ({#grant}, 'X', {E})$q$);
SELECT pg_temp.step('Subventions', 'Le coordinateur définit une activité', 'C', 'passe',
  $q$INSERT INTO public.grant_activities (grant_id, title) VALUES ({#grant}, 'MX activité') RETURNING id$q$);
SELECT pg_temp.step('Subventions', 'Le chef de projet ne définit pas les activités contractuelles', 'PM', 'refus',
  $q$INSERT INTO public.grant_activities (grant_id, title) VALUES ({#grant}, 'X')$q$);
SELECT pg_temp.step('Subventions', 'Le chef de projet ne crée pas d''indicateur de subvention', 'PM', 'refus',
  $q$INSERT INTO public.grant_indicators (grant_id, name) VALUES ({#grant}, 'X')$q$);
SELECT pg_temp.step('Subventions', 'Le chef de projet ne crée pas de convention', 'PM', 'refus',
  $q$INSERT INTO public.grants (code, name, organization, amount_total, currency, taux_change, project_id, status) VALUES ('GRT-X', 'X', 'X', 1, 'XOF', 1, {#project}, 'active')$q$);

SELECT pg_temp.step('Rapports bailleurs', 'Le chef de projet enregistre une version du rapport narratif', 'PM', 'passe',
  $q$INSERT INTO public.donor_report_versions (grant_id, created_by, template, period_label) VALUES ({#grant}, {PM}, 'eu', 'T1 2027') RETURNING id$q$);
SELECT pg_temp.step('Rapports bailleurs', 'Le bailleur ne crée pas de version du rapport', 'F', 'refus',
  $q$INSERT INTO public.donor_report_versions (grant_id, created_by, template, period_label) VALUES ({#grant}, {F}, 'eu', 'T1 2027')$q$);

-- ═══ Accélération et accompagnement : structure gérée par l'équipe ═══════════════
SELECT pg_temp.step('Cohortes', 'Le coordinateur crée une cohorte', 'C', 'passe',
  $q$INSERT INTO public.cohorts (name) VALUES ('MX cohorte') RETURNING id$q$);
SELECT pg_temp.step('Cohortes', 'Le mentor ne crée pas de cohorte', 'M', 'refus',
  $q$INSERT INTO public.cohorts (name) VALUES ('X')$q$);
SELECT pg_temp.step('Cohortes', 'Une entreprise ne crée pas de cohorte', 'E', 'refus',
  $q$INSERT INTO public.cohorts (name) VALUES ('X')$q$);
SELECT pg_temp.step('Matching', 'Le mentor ne s''apparie pas seul', 'M', 'refus',
  $q$INSERT INTO public.mentor_matches (mentor_id, startup_id) VALUES ({M}, {#startup_e})$q$);
SELECT pg_temp.step('Mentors', 'Le mentor met à jour son profil', 'M', 'passe',
  $q$UPDATE public.mentor_profiles SET bio = 'MX bio' WHERE user_id = {M}$q$);
SELECT pg_temp.step('Mentors', 'Une entreprise ne modifie pas le profil du mentor', 'E', 'refus',
  $q$UPDATE public.mentor_profiles SET bio = 'piraté' WHERE user_id = {M}$q$);
SELECT pg_temp.step('LMS', 'Le coordinateur crée un cours', 'C', 'passe',
  $q$INSERT INTO public.courses (title, is_published) VALUES ('MX cours', true) RETURNING id$q$, 'course');
SELECT pg_temp.step('LMS', 'Une entreprise ne crée pas de cours', 'E', 'refus',
  $q$INSERT INTO public.courses (title) VALUES ('X')$q$);
SELECT pg_temp.step('LMS', 'Une entreprise s''inscrit au cours', 'E', 'passe',
  $q$INSERT INTO public.course_enrollments (course_id, user_id, progress) VALUES ({#course}, {E}, 0) RETURNING id$q$, 'enroll');
SELECT pg_temp.step('LMS', 'Une autre entreprise ne modifie pas cette progression', 'E2', 'refus',
  $q$UPDATE public.course_enrollments SET progress = 100 WHERE id = {#enroll}$q$);
SELECT pg_temp.step('Enquêtes', 'Une entreprise ne crée pas d''enquête', 'E', 'refus',
  $q$INSERT INTO public.surveys (title) VALUES ('X')$q$);
SELECT pg_temp.step('Collecte', 'Une entreprise ne crée pas de formulaire', 'E', 'refus',
  $q$INSERT INTO public.data_collection_forms (title) VALUES ('X')$q$);
SELECT pg_temp.step('Événements', 'Une entreprise ne crée pas d''événement', 'E', 'refus',
  $q$INSERT INTO public.events (title, start_at) VALUES ('X', now())$q$);
SELECT pg_temp.step('Événements', 'Une entreprise s''inscrit à l''événement', 'E', 'passe',
  $q$INSERT INTO public.event_registrations (event_id, user_id) VALUES ({#event}, {E}) RETURNING id$q$);
SELECT pg_temp.step('Événements', 'Une entreprise n''inscrit pas quelqu''un d''autre', 'E2', 'refus',
  $q$INSERT INTO public.event_registrations (event_id, user_id) VALUES ({#event}, {E})$q$);
SELECT pg_temp.step('Ressources', 'Le coordinateur publie une ressource', 'C', 'passe',
  $q$INSERT INTO public.resources (title) VALUES ('MX guide') RETURNING id$q$);
SELECT pg_temp.step('Ressources', 'Le coordinateur publie une ressource du programme (non publique)', 'C', 'passe',
  $q$INSERT INTO public.resources (title, program_id, is_public) VALUES ('MX modèle programme', {#program}, false) RETURNING id$q$, 'res_prog');
SELECT pg_temp.step('Ressources', 'Le chef de projet du programme la voit', 'PM', 'lit>0',
  $q$SELECT 1 FROM public.resources WHERE id = {#res_prog}$q$);
SELECT pg_temp.step('Ressources', 'Le bailleur du programme la voit', 'F', 'lit>0',
  $q$SELECT 1 FROM public.resources WHERE id = {#res_prog}$q$);
SELECT pg_temp.step('Ressources', 'Une entreprise hors programme ne la voit pas', 'E2', 'lit=0',
  $q$SELECT 1 FROM public.resources WHERE id = {#res_prog}$q$);
SELECT pg_temp.step('Ressources', 'Le staff ne publie pas dans la bibliothèque', 'S', 'refus',
  $q$INSERT INTO public.resources (title) VALUES ('X')$q$);
SELECT pg_temp.step('Ressources', 'Une entreprise ne publie pas dans la bibliothèque', 'E', 'refus',
  $q$INSERT INTO public.resources (title) VALUES ('X')$q$);
SELECT pg_temp.step('Partenaires', 'Le staff ne crée pas de partenaire stratégique', 'S', 'refus',
  $q$INSERT INTO public.partners (name) VALUES ('X')$q$);

-- ═══ Prise de rendez-vous ═════════════════════════════════════════════════════════
SELECT pg_temp.step('Prise de RDV', 'Le mentor ouvre un créneau', 'M', 'passe',
  $q$INSERT INTO public.mentor_availability_slots (mentor_id, start_at, end_at) VALUES ({M}, now() + interval '3 days', now() + interval '3 days 1 hour') RETURNING id$q$, 'slot');
SELECT pg_temp.step('Prise de RDV', 'Une entreprise n''ouvre pas de créneau de mentor', 'E', 'refus',
  $q$INSERT INTO public.mentor_availability_slots (mentor_id, start_at, end_at) VALUES ({E}, now() + interval '4 days', now() + interval '4 days 1 hour')$q$);
SELECT pg_temp.step('Prise de RDV', 'Une entreprise réserve le créneau', 'E', 'passe',
  $q$UPDATE public.mentor_availability_slots SET is_booked = true, booked_by = {E} WHERE id = {#slot}$q$);
SELECT pg_temp.step('Prise de RDV', 'Une autre entreprise ne prend pas le créneau déjà réservé', 'E2', 'refus',
  $q$UPDATE public.mentor_availability_slots SET booked_by = {E2} WHERE id = {#slot}$q$);

-- ═══ Messagerie ═══════════════════════════════════════════════════════════════════
SELECT pg_temp.step('Messagerie', 'Une entreprise crée un canal', 'E', 'passe',
  $q$INSERT INTO public.channels (name, created_by) VALUES ('mx-canal', {E}) RETURNING id$q$, 'channel');
SELECT pg_temp.step('Messagerie', 'Un non-membre n''écrit pas dans le canal', 'E2', 'refus',
  $q$INSERT INTO public.channel_messages (channel_id, sender_id, content) VALUES ({#channel}, {E2}, 'intrus')$q$);
SELECT pg_temp.step('Messagerie', 'On n''écrit pas au nom d''un autre', 'E2', 'refus',
  $q$INSERT INTO public.channel_messages (channel_id, sender_id, content) VALUES ({#channel}, {E}, 'usurpation')$q$);

-- ═══ Gestion interne : achats ═════════════════════════════════════════════════════
SELECT pg_temp.step('Bons de commande', 'Le staff émet un bon de commande', 'S', 'passe',
  $q$INSERT INTO public.purchase_orders (po_number, supplier_id) VALUES ('BC-MX-001', {#supplier}) RETURNING id$q$);
SELECT pg_temp.step('Bons de commande', 'Le chef de projet n''émet pas de bon de commande', 'PM', 'refus',
  $q$INSERT INTO public.purchase_orders (po_number, supplier_id) VALUES ('BC-MX-002', {#supplier})$q$);
SELECT pg_temp.step('Bons de commande', 'Une entreprise ne voit pas les achats', 'E', 'lit=0',
  $q$SELECT 1 FROM public.purchase_orders WHERE po_number = 'BC-MX-001'$q$);

-- ═══ Résultat ══════════════════════════════════════════════════════════════════════
SELECT json_agg(json_build_object('n', n, 'p', processus, 'qui', profil, 'etape', etape, 'attendu', attendu, 'obtenu', obtenu,
       'ok', CASE attendu WHEN 'passe' THEN obtenu = 'passe' WHEN 'refus' THEN obtenu = 'refus'
                  WHEN 'lit>0' THEN obtenu LIKE 'lit %' AND obtenu <> 'lit 0' WHEN 'lit=0' THEN obtenu = 'lit 0' END,
       'detail', detail) ORDER BY n) AS resultat
FROM _r;

ROLLBACK;
