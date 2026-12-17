-- Jeu de données de recette (base de TEST uniquement) — partie 3 : modules réactivés
-- (formation, mise en relation, alumni, table de capitalisation, enquêtes, collecte de données,
-- webhooks). Fictif. Rejouable (identifiants fixes, ON CONFLICT DO NOTHING).
-- Dépend des parties 1 et 2.

-- Formation en ligne
INSERT INTO public.courses (id, title, description, level, duration_hours, modules_count, instructor_id, program_id, is_published) VALUES
 ('c0000001-0000-4000-8000-000000000001','Gestion financière de la petite entreprise rurale','Tenir sa caisse, calculer sa marge, préparer un dossier de crédit','beginner',6,3,'a0000001-0000-4000-8000-000000000005','a5749529-bdc8-4cc3-984b-8c415ba0c9dc',true)
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.course_modules (id, course_id, title, content, module_order, duration_minutes, module_type) VALUES
 ('c0000002-0000-4000-8000-000000000001','c0000001-0000-4000-8000-000000000001','Tenir un cahier de caisse','Enregistrer chaque entrée et sortie le jour même ; faire le point chaque semaine.',1,60,'lesson'),
 ('c0000002-0000-4000-8000-000000000002','c0000001-0000-4000-8000-000000000001','Calculer son prix de revient et sa marge','Coût des matières + main-d''œuvre + frais généraux ; marge = prix de vente − prix de revient.',2,90,'lesson'),
 ('c0000002-0000-4000-8000-000000000003','c0000001-0000-4000-8000-000000000001','Préparer un dossier de crédit','Pièces demandées par une institution de microfinance et plan de remboursement.',3,90,'lesson')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.course_enrollments (id, course_id, user_id, progress) VALUES
 ('c0000003-0000-4000-8000-000000000001','c0000001-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000001',66),
 ('c0000003-0000-4000-8000-000000000002','c0000001-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000002',33)
ON CONFLICT (id) DO NOTHING;

-- Mise en relation mentor ↔ entreprise
INSERT INTO public.mentor_matches (id, mentor_id, startup_id, match_score, status) VALUES
 ('c0000004-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000004','a0000003-0000-4000-8000-000000000003',82,'active'),
 ('c0000004-0000-4000-8000-000000000002','a0000001-0000-4000-8000-000000000005','a0000003-0000-4000-8000-000000000002',76,'active')
ON CONFLICT (id) DO NOTHING;

-- Alumni : une entreprise sortie d'un programme précédent
INSERT INTO public.startups (id, name, description, sector, stage, country, city, team_size, is_alumni, alumni_date, alumni_notes, contact_person) VALUES
 ('a0000003-0000-4000-8000-000000000010','Tambacounda Céréales (fictive)','Décorticage et ensachage de mil et de maïs','Agroalimentaire','croissance','Sénégal','Tambacounda',14,true,'2025-12-15','Sortie du programme pilote 2024-2025 ; 9 emplois créés','Coumba Ndao')
ON CONFLICT (id) DO NOTHING;

-- Table de capitalisation de Kédougou Agro Transformation
INSERT INTO public.cap_table_entries (id, startup_id, holder_type, holder_name, shares, share_class, ownership_pct, notes) VALUES
 ('c0000005-0000-4000-8000-000000000001','a0000003-0000-4000-8000-000000000001','founder','Aminata Diallo',7000,'common',70,'Fondatrice'),
 ('c0000005-0000-4000-8000-000000000002','a0000003-0000-4000-8000-000000000001','investor','Fonds d''amorçage rural (fictif)',2000,'preferred_a',20,'Entrée en 2026'),
 ('c0000005-0000-4000-8000-000000000003','a0000003-0000-4000-8000-000000000001','esop','Réserve salariés',1000,'option',10,'Plan d''intéressement')
ON CONFLICT (id) DO NOTHING;

-- Enquêtes
INSERT INTO public.surveys (id, title, description, survey_type, target_type, program_id, is_active, created_by) VALUES
 ('c0000006-0000-4000-8000-000000000001','Satisfaction — atelier accès au financement','À remplir après l''atelier du 18 décembre','satisfaction','entrepreneurs','a5749529-bdc8-4cc3-984b-8c415ba0c9dc',true,'de31defb-e72f-4830-8338-f772322df0ef')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.survey_responses (id, survey_id, respondent_id, rating, feedback) VALUES
 ('c0000007-0000-4000-8000-000000000001','c0000006-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000001',5,'Très utile, surtout la partie sur les garanties.'),
 ('c0000007-0000-4000-8000-000000000002','c0000006-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000002',4,'Il manquait un exemple de plan de remboursement.')
ON CONFLICT (id) DO NOTHING;

-- Collecte de données trimestrielle auprès des entreprises
INSERT INTO public.data_collection_forms (id, title, description, program_id, frequency, fields, is_active, created_by) VALUES
 ('c0000008-0000-4000-8000-000000000001','Suivi trimestriel des entreprises PAERID','Chiffre d''affaires, emplois et accès au financement','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','quarterly',
  '[{"id":"ca","label":"Chiffre d''affaires du trimestre (XOF)","type":"number","required":true},
    {"id":"emplois","label":"Emplois à temps plein","type":"number","required":true},
    {"id":"femmes","label":"Dont femmes","type":"number","required":false},
    {"id":"credit","label":"Crédit obtenu ce trimestre","type":"boolean","required":false}]',
  true,'de31defb-e72f-4830-8338-f772322df0ef')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.data_collection_responses (id, form_id, startup_id, respondent_id, responses, period, status, submitted_at) VALUES
 ('c0000009-0000-4000-8000-000000000001','c0000008-0000-4000-8000-000000000001','a0000003-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000001','{"ca":7200000,"emplois":8,"femmes":5,"credit":true}','T4 2026','submitted','2026-12-10')
ON CONFLICT (id) DO NOTHING;

-- Webhook de test (adresse non routable : aucun envoi réel)
INSERT INTO public.webhook_configs (id, name, url, event_type, is_active, created_by) VALUES
 ('c000000a-0000-4000-8000-000000000001','Recette — candidatures','https://example.invalid/webhooks/candidatures','application_submitted',false,'de31defb-e72f-4830-8338-f772322df0ef')
ON CONFLICT (id) DO NOTHING;
