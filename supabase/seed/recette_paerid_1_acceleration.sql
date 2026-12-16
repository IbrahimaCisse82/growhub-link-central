-- Jeu de données de recette (base de TEST uniquement) — partie 1 : personnes, accélération,
-- accompagnement, réseau, tâches du projet PAERID.
-- Personnes et structures fictives. Rejouable : identifiants fixes + ON CONFLICT DO NOTHING.
-- Dépend du projet PAERID déjà présent (programme a5749529…, projet 669ff542…).

-- Personnes fictives (pas de mot de passe : comptes non connectables)
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, email_confirmed_at)
VALUES
 ('a0000001-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','aminata.diallo@recette.invalid','{"provider":"email","providers":["email"]}','{"full_name":"Aminata Diallo"}',now(),now(),now()),
 ('a0000001-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','moussa.ndiaye@recette.invalid','{"provider":"email","providers":["email"]}','{"full_name":"Moussa Ndiaye"}',now(),now(),now()),
 ('a0000001-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','fatou.sow@recette.invalid','{"provider":"email","providers":["email"]}','{"full_name":"Fatou Sow"}',now(),now(),now()),
 ('a0000001-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ousmane.ba@recette.invalid','{"provider":"email","providers":["email"]}','{"full_name":"Ousmane Ba"}',now(),now(),now()),
 ('a0000001-0000-4000-8000-000000000005','00000000-0000-0000-0000-000000000000','authenticated','authenticated','awa.faye@recette.invalid','{"provider":"email","providers":["email"]}','{"full_name":"Awa Faye"}',now(),now(),now()),
 ('a0000001-0000-4000-8000-000000000006','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ibrahima.sarr@recette.invalid','{"provider":"email","providers":["email"]}','{"full_name":"Ibrahima Sarr"}',now(),now(),now())
ON CONFLICT (id) DO NOTHING;

UPDATE public.profiles SET is_approved = true,
  organization = CASE user_id
    WHEN 'a0000001-0000-4000-8000-000000000001' THEN 'Kédougou Agro Transformation'
    WHEN 'a0000001-0000-4000-8000-000000000002' THEN 'Kolda Lait Frais'
    WHEN 'a0000001-0000-4000-8000-000000000003' THEN 'Ziguinchor Fruits Séchés'
    WHEN 'a0000001-0000-4000-8000-000000000004' THEN 'Cabinet Ba Conseil'
    WHEN 'a0000001-0000-4000-8000-000000000005' THEN 'Faye Finance Rurale'
    ELSE 'GROW HUB SARL' END,
  position = CASE user_id
    WHEN 'a0000001-0000-4000-8000-000000000004' THEN 'Mentor agro-industrie'
    WHEN 'a0000001-0000-4000-8000-000000000005' THEN 'Mentore finance'
    WHEN 'a0000001-0000-4000-8000-000000000006' THEN 'Chargé de suivi PAERID'
    ELSE 'Fondatrice / fondateur' END
WHERE user_id::text LIKE 'a0000001-%';

INSERT INTO public.user_roles (user_id, role) VALUES
 ('a0000001-0000-4000-8000-000000000004','mentor'),
 ('a0000001-0000-4000-8000-000000000005','mentor'),
 ('a0000001-0000-4000-8000-000000000006','project_manager')
ON CONFLICT DO NOTHING;

-- Cohorte et entreprises accompagnées
INSERT INTO public.cohorts (id, name, description, status, start_date, end_date, max_startups, project_id) VALUES
 ('a0000002-0000-4000-8000-000000000001','Cohorte PAERID 2026 — Sud','Première cohorte d''entreprises rurales de Kédougou, Kolda et Ziguinchor','active','2026-03-01','2026-12-31',20,'669ff542-7111-4ee4-9f11-e7b85a781c64')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.startups (id, name, description, sector, stage, founder_id, cohort_id, country, city, team_size, founded_date, revenue_monthly, contact_person, email, phone) VALUES
 ('a0000003-0000-4000-8000-000000000001','Kédougou Agro Transformation','Transformation de fonio et de pain de singe','Agroalimentaire','croissance','a0000001-0000-4000-8000-000000000001','a0000002-0000-4000-8000-000000000001','Sénégal','Kédougou',8,'2021-05-10',2400000,'Aminata Diallo','aminata.diallo@recette.invalid','+221 77 000 00 01'),
 ('a0000003-0000-4000-8000-000000000002','Kolda Lait Frais','Mini-laiterie et collecte auprès de 120 éleveurs','Agriculture','incubation','a0000001-0000-4000-8000-000000000002','a0000002-0000-4000-8000-000000000001','Sénégal','Kolda',5,'2022-09-01',1100000,'Moussa Ndiaye','moussa.ndiaye@recette.invalid','+221 77 000 00 02'),
 ('a0000003-0000-4000-8000-000000000003','Ziguinchor Fruits Séchés','Séchage solaire de mangues et d''anacarde','Agroalimentaire','mvp','a0000001-0000-4000-8000-000000000003','a0000002-0000-4000-8000-000000000001','Sénégal','Ziguinchor',6,'2023-02-15',850000,'Fatou Sow','fatou.sow@recette.invalid','+221 77 000 00 03')
ON CONFLICT (id) DO NOTHING;

-- Candidatures (une par étape de sélection)
INSERT INTO public.applications (id, startup_id, program_id, cohort_id, project_id, applicant_id, status, motivation, score, submitted_at) VALUES
 ('a0000004-0000-4000-8000-000000000001','a0000003-0000-4000-8000-000000000001','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','a0000002-0000-4000-8000-000000000001','669ff542-7111-4ee4-9f11-e7b85a781c64','a0000001-0000-4000-8000-000000000001','accepted','Passer de 2 à 6 tonnes de fonio transformé par mois',86,'2026-01-20'),
 ('a0000004-0000-4000-8000-000000000002','a0000003-0000-4000-8000-000000000002','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','a0000002-0000-4000-8000-000000000001','669ff542-7111-4ee4-9f11-e7b85a781c64','a0000001-0000-4000-8000-000000000002','due_diligence','Financer une chaîne du froid pour la collecte',74,'2026-01-28'),
 ('a0000004-0000-4000-8000-000000000003','a0000003-0000-4000-8000-000000000003','a5749529-bdc8-4cc3-984b-8c415ba0c9dc',NULL,'669ff542-7111-4ee4-9f11-e7b85a781c64','a0000001-0000-4000-8000-000000000003','screening','Certifier la production pour l''export',NULL,'2026-02-05')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.public_applications (id, full_name, email, phone, startup_name, sector, stage, pitch, motivation, program_id, project_id, status) VALUES
 ('a0000005-0000-4000-8000-000000000001','Mariama Cissé','mariama.cisse@recette.invalid','+221 77 000 00 10','Sédhiou Miel Bio','Agriculture','ideation','Production de miel bio avec 40 apiculteurs','Accéder à un premier financement','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','669ff542-7111-4ee4-9f11-e7b85a781c64','pending')
ON CONFLICT (id) DO NOTHING;

-- Accompagnement
INSERT INTO public.mentor_profiles (id, user_id, expertise_areas, bio, hourly_rate, availability, max_startups) VALUES
 ('a0000006-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000004',ARRAY['Agro-industrie','Qualité','Export'],'15 ans en transformation agroalimentaire',25000,'Mardi et jeudi',4),
 ('a0000006-0000-4000-8000-000000000002','a0000001-0000-4000-8000-000000000005',ARRAY['Finance','Crédit','Microfinance'],'Ancienne directrice d''agence de microfinance',30000,'Lundi',3)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.coaching_sessions (id, mentor_id, startup_id, title, description, scheduled_at, duration_minutes, status, notes, rating) VALUES
 ('a0000007-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000004','a0000003-0000-4000-8000-000000000001','Plan qualité HACCP','Préparer l''audit de certification','2026-11-18 10:00+00',90,'completed','Plan HACCP rédigé à 70 %',5),
 ('a0000007-0000-4000-8000-000000000002','a0000001-0000-4000-8000-000000000005','a0000003-0000-4000-8000-000000000002','Dossier de crédit équipement','Préparer la demande de prêt pour la chaîne du froid','2026-12-22 15:00+00',60,'planned',NULL,NULL)
ON CONFLICT (id) DO NOTHING;

-- Réseau
INSERT INTO public.events (id, title, description, event_type, location, is_online, start_at, end_at, max_attendees, program_id, organizer_id) VALUES
 ('a0000008-0000-4000-8000-000000000001','Comité de sélection PAERID — cohorte 2','Examen des candidatures de la deuxième cohorte','committee','Ziguinchor, Hôtel Kadiandoumagne',false,'2027-01-15 09:00+00','2027-01-15 17:00+00',15,'a5749529-bdc8-4cc3-984b-8c415ba0c9dc','de31defb-e72f-4830-8338-f772322df0ef'),
 ('a0000008-0000-4000-8000-000000000002','Atelier accès au financement','Banques, SFD et fonds de garantie : comment préparer son dossier','workshop',NULL,true,'2026-12-18 14:00+00','2026-12-18 16:30+00',60,'a5749529-bdc8-4cc3-984b-8c415ba0c9dc','de31defb-e72f-4830-8338-f772322df0ef')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.event_registrations (id, event_id, user_id) VALUES
 ('a0000009-0000-4000-8000-000000000001','a0000008-0000-4000-8000-000000000002','a0000001-0000-4000-8000-000000000001'),
 ('a0000009-0000-4000-8000-000000000002','a0000008-0000-4000-8000-000000000002','a0000001-0000-4000-8000-000000000002')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.partners (id, name, type, contact_name, contact_email, country, sector, program_id, status, description) VALUES
 ('a000000a-0000-4000-8000-000000000001','Banque agricole (fictive)','investor','Service PME','pme@recette.invalid','Sénégal','Finance','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','active','Ligne de crédit dédiée aux bénéficiaires'),
 ('a000000a-0000-4000-8000-000000000002','Chambre de commerce de Kolda (fictive)','partner','Secrétariat','ccik@recette.invalid','Sénégal','Institutionnel','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','active','Formalisation des entreprises')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.resources (id, title, description, type, category, program_id, uploaded_by, is_public, tags) VALUES
 ('a000000b-0000-4000-8000-000000000001','Modèle de plan d''affaires PAERID','Gabarit à remplir par les bénéficiaires','template','Gestion','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','de31defb-e72f-4830-8338-f772322df0ef',false,ARRAY['plan','modèle']),
 ('a000000b-0000-4000-8000-000000000002','Guide HACCP simplifié','Bonnes pratiques d''hygiène en transformation','document','Qualité','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','de31defb-e72f-4830-8338-f772322df0ef',false,ARRAY['qualité'])
ON CONFLICT (id) DO NOTHING;

-- Messagerie : une conversation entre l'admin de test et une bénéficiaire
INSERT INTO public.conversations (id, title, is_group) VALUES ('a000000c-0000-4000-8000-000000000001','Suivi Kédougou Agro',false) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.conversation_participants (id, conversation_id, user_id) VALUES
 ('a000000d-0000-4000-8000-000000000001','a000000c-0000-4000-8000-000000000001','de31defb-e72f-4830-8338-f772322df0ef'),
 ('a000000d-0000-4000-8000-000000000002','a000000c-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000001')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.messages (id, conversation_id, sender_id, content, created_at) VALUES
 ('a000000e-0000-4000-8000-000000000001','a000000c-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000001','Bonjour, le devis du séchoir est prêt. Je l''envoie pour validation ?','2026-12-14 09:12+00')
ON CONFLICT (id) DO NOTHING;

-- Projet PAERID : jalons et tâches
INSERT INTO public.milestones (id, project_id, title, description, due_date, status) VALUES
 ('a000000f-0000-4000-8000-000000000001','669ff542-7111-4ee4-9f11-e7b85a781c64','Sélection de la cohorte 1','20 entreprises retenues','2026-03-01','completed'),
 ('a000000f-0000-4000-8000-000000000002','669ff542-7111-4ee4-9f11-e7b85a781c64','Premiers crédits accordés','10 dossiers financés','2027-03-31','pending')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tasks (id, project_id, title, description, status, priority, assignee_id, due_date) VALUES
 ('a0000010-0000-4000-8000-000000000001','669ff542-7111-4ee4-9f11-e7b85a781c64','Préparer le comité de sélection cohorte 2','Grille d''évaluation et convocations','in_progress','high','a0000001-0000-4000-8000-000000000006','2027-01-08'),
 ('a0000010-0000-4000-8000-000000000002','669ff542-7111-4ee4-9f11-e7b85a781c64','Rapport semestriel au bailleur','Narratif + financier S2 2026','todo','critical','de31defb-e72f-4830-8338-f772322df0ef','2027-01-31'),
 ('a0000010-0000-4000-8000-000000000003','669ff542-7111-4ee4-9f11-e7b85a781c64','Visite terrain Kolda','Suivi de la mini-laiterie','done','medium','a0000001-0000-4000-8000-000000000006','2026-11-30')
ON CONFLICT (id) DO NOTHING;
