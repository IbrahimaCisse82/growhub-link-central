-- Jeu de données de recette (base de TEST uniquement) — partie 2 : subvention, RH, CRM,
-- achats, comptabilité, trésorerie, suivi-évaluation, rapports, messagerie d'équipe.
-- Montants et structures fictifs. Rejouable (identifiants fixes, ON CONFLICT DO NOTHING).
-- Dépend de la partie 1 et du plan comptable (migration 20260915220512).

-- Exercice 2026 ouvert (nécessaire aux écritures et aux mouvements de trésorerie)
INSERT INTO public.accounting_fiscal_years (id, label, start_date, end_date, status)
SELECT 'b0000001-0000-4000-8000-000000000001', 'Exercice 2026', '2026-01-01', '2026-12-31', 'open'
WHERE NOT EXISTS (SELECT 1 FROM public.accounting_fiscal_years WHERE start_date <= '2026-12-31' AND end_date >= '2026-01-01');

-- Subvention PAERID : tranche reçue, dépenses, indicateur, rapport
INSERT INTO public.grant_disbursements (id, grant_id, tranche_number, label, amount_requested, amount_approved, amount_received, status, requested_at, approved_at, received_at, justification) VALUES
 ('b0000002-0000-4000-8000-000000000001','193288be-d7c3-453c-8a9b-0f4453c50df6',1,'Tranche 1 — démarrage',1200000,1200000,1200000,'received','2026-01-15','2026-02-01','2026-02-20','Avance de démarrage prévue à la convention'),
 ('b0000002-0000-4000-8000-000000000002','193288be-d7c3-453c-8a9b-0f4453c50df6',2,'Tranche 2',1500000,NULL,NULL,'pending','2026-12-01',NULL,NULL,'Après rapport semestriel S2 2026')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.grant_transactions (id, grant_id, budget_code, label, description, amount, transaction_date, category, vendor, reference, approval_status) VALUES
 ('b0000003-0000-4000-8000-000000000001','193288be-d7c3-453c-8a9b-0f4453c50df6','WP1','Formation des entrepreneurs — session Kédougou','3 jours, 25 participants',18500,'2026-04-14','Formation','Cabinet Ba Conseil (fictif)','FAC-2026-014','approved'),
 ('b0000003-0000-4000-8000-000000000002','193288be-d7c3-453c-8a9b-0f4453c50df6','WP2','Séchoirs solaires — Ziguinchor','2 séchoirs de 500 kg',42000,'2026-07-02','Équipement','Solaire Casamance (fictif)','FAC-2026-077','approved'),
 ('b0000003-0000-4000-8000-000000000003','193288be-d7c3-453c-8a9b-0f4453c50df6','WP4','Missions de suivi T4','Carburant et per diem',6300,'2026-11-28','Fonctionnement',NULL,'NDF-2026-112','draft')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.grant_indicators (id, grant_id, name, category, unit, baseline_value, target_value, current_value, frequency, responsible) VALUES
 ('b0000004-0000-4000-8000-000000000001','193288be-d7c3-453c-8a9b-0f4453c50df6','Entreprises rurales accompagnées','Extrant','entreprises',0,500,120,'Trimestrielle','Ibrahima Sarr'),
 ('b0000004-0000-4000-8000-000000000002','193288be-d7c3-453c-8a9b-0f4453c50df6','Part de femmes bénéficiaires','Résultat','%',0,50,46,'Semestrielle','Ibrahima Sarr')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.grant_reports (id, grant_id, period_type, period_label, start_date, end_date, amount_declared, status, notes) VALUES
 ('b0000005-0000-4000-8000-000000000001','193288be-d7c3-453c-8a9b-0f4453c50df6','semiannual','S1 2026','2026-01-01','2026-06-30',60500,'submitted','Rapport financier S1')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.donor_report_versions (id, grant_id, template, period_label, start_date, end_date, narrative, version, status, created_by) VALUES
 ('b0000006-0000-4000-8000-000000000001','193288be-d7c3-453c-8a9b-0f4453c50df6','eu_intpa','S2 2026','2026-07-01','2026-12-31',
  '{"progress":"120 entreprises accompagnées, dont 46 % dirigées par des femmes. Deux séchoirs solaires installés à Ziguinchor.","challenges":"Accès au crédit plus lent que prévu pour les entreprises non formalisées.","nextSteps":"Comité de sélection de la cohorte 2 en janvier 2027.","lessons":"Le coaching de proximité accélère la formalisation."}',
  1,'draft','de31defb-e72f-4830-8338-f772322df0ef')
ON CONFLICT (id) DO NOTHING;

-- Suivi-évaluation et impact
INSERT INTO public.project_indicators (id, project_id, name, category, unit, baseline_value, target_value, current_value, frequency, responsible) VALUES
 ('b0000007-0000-4000-8000-000000000001','669ff542-7111-4ee4-9f11-e7b85a781c64','Emplois créés ou consolidés','Impact','emplois',0,5000,640,'Semestrielle','Ibrahima Sarr')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.me_measurements (id, project_indicator_id, project_id, phase, measured_value, measured_at, sample_size, methodology, notes) VALUES
 ('b0000008-0000-4000-8000-000000000001','b0000007-0000-4000-8000-000000000001','669ff542-7111-4ee4-9f11-e7b85a781c64','midline',640,'2026-11-30',120,'Enquête auprès des entreprises de la cohorte 1','Mesure à mi-parcours')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.impact_indicators (id, program_id, project_id, sdg_number, indicator_name, unit, target_value, actual_value, period_start, period_end) VALUES
 ('b0000009-0000-4000-8000-000000000001','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','669ff542-7111-4ee4-9f11-e7b85a781c64',8,'Emplois décents créés','emplois',5000,640,'2026-01-01','2030-12-31'),
 ('b0000009-0000-4000-8000-000000000002','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','669ff542-7111-4ee4-9f11-e7b85a781c64',5,'Entreprises dirigées par des femmes','entreprises',250,55,'2026-01-01','2030-12-31')
ON CONFLICT (id) DO NOTHING;

-- RH : trois salariés de l'équipe projet
INSERT INTO public.hr_employees (id, matricule, prenom, nom, sexe, nationalite, telephone, email, situation_famille, femmes, enfants, fonction, convention, categorie, statut, contrat, date_entree, salaire_base, sursalaire, is_active, default_project_id) VALUES
 ('b000000a-0000-4000-8000-000000000001','GH-001','Ibrahima','Sarr','M','Sénégalaise','+221 77 000 01 01','ibrahima.sarr@recette.invalid','Marié',1,2,'Chargé de suivi-évaluation','COMMERCE','Cadre','cadres','CDI','2026-01-02',650000,50000,true,'669ff542-7111-4ee4-9f11-e7b85a781c64'),
 ('b000000a-0000-4000-8000-000000000002','GH-002','Khady','Mbaye','F','Sénégalaise','+221 77 000 01 02','khady.mbaye@recette.invalid','Célibataire',0,0,'Assistante administrative et financière','COMMERCE','Employé','employés','CDI','2026-02-01',350000,0,true,'669ff542-7111-4ee4-9f11-e7b85a781c64'),
 ('b000000a-0000-4000-8000-000000000003','GH-003','Lamine','Diatta','M','Sénégalaise','+221 77 000 01 03','lamine.diatta@recette.invalid','Marié',1,3,'Animateur terrain Ziguinchor','COMMERCE','Employé','employés','CDD','2026-03-15',250000,0,true,'669ff542-7111-4ee4-9f11-e7b85a781c64')
ON CONFLICT (id) DO NOTHING;

-- CRM : un client, un fournisseur, une facture émise avec paiement partiel
INSERT INTO public.crm_contreparties (id, name, party_type, is_client, is_supplier, email, phone, city, country, contact_person, startup_id) VALUES
 ('b000000b-0000-4000-8000-000000000001','Kolda Lait Frais','client',true,false,'moussa.ndiaye@recette.invalid','+221 77 000 00 02','Kolda','Sénégal','Moussa Ndiaye','a0000003-0000-4000-8000-000000000002'),
 ('b000000b-0000-4000-8000-000000000002','Solaire Casamance (fictif)','fournisseur',false,true,'contact@solaire.recette.invalid','+221 33 000 00 20','Ziguinchor','Sénégal','Service commercial',NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.crm_invoices (id, invoice_number, direction, contrepartie_id, issue_date, due_date, currency, subtotal, tax_rate, tax_amount, total, status, reference, project_id, payment_terms) VALUES
 ('b000000c-0000-4000-8000-000000000001','FAC-REC-2026-001','emise','b000000b-0000-4000-8000-000000000001','2026-11-05','2026-12-05','XOF',500000,18,90000,590000,'envoyee','Diagnostic qualité laiterie','669ff542-7111-4ee4-9f11-e7b85a781c64','30 jours')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.crm_invoice_lines (id, invoice_id, description, quantity, unit_price, tax_rate, line_total, sort_order) VALUES
 ('b000000d-0000-4000-8000-000000000001','b000000c-0000-4000-8000-000000000001','Diagnostic qualité et plan HACCP',1,350000,18,350000,1),
 ('b000000d-0000-4000-8000-000000000002','b000000c-0000-4000-8000-000000000001','Formation du personnel (1 jour)',1,150000,18,150000,2)
ON CONFLICT (id) DO NOTHING;

-- Achats : bon de commande au fournisseur
INSERT INTO public.purchase_orders (id, po_number, supplier_id, project_id, issue_date, expected_delivery_date, delivery_address, currency, tax_rate, subtotal, tax_amount, total, status, payment_terms, notes) VALUES
 ('b000000e-0000-4000-8000-000000000001','BC-REC-2026-001','b000000b-0000-4000-8000-000000000002','669ff542-7111-4ee4-9f11-e7b85a781c64','2026-12-02','2027-01-10','Site de séchage, Ziguinchor','XOF',18,6000000,1080000,7080000,'envoye','50 % à la commande, 50 % à la livraison','Troisième séchoir solaire')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.purchase_order_lines (id, purchase_order_id, description, quantity, unit, unit_price, tax_rate, line_total, sort_order) VALUES
 ('b000000f-0000-4000-8000-000000000001','b000000e-0000-4000-8000-000000000001','Séchoir solaire 500 kg, installé',1,'unité',6000000,18,6000000,1)
ON CONFLICT (id) DO NOTHING;

-- Trésorerie : encaissement de la tranche 1 (en XOF, contrepartie subvention)
INSERT INTO public.treasury_movements (id, movement_date, direction, category, label, amount, treasury_account_id, counterpart_account)
SELECT 'b0000010-0000-4000-8000-000000000001', '2026-02-20', 'encaissement', 'subvention', 'Tranche 1 PAERID reçue', 720000000, id, '471'
FROM public.treasury_accounts WHERE account_code = '5211' LIMIT 1
ON CONFLICT (id) DO NOTHING;

-- Messagerie d'équipe : un canal projet
INSERT INTO public.channels (id, name, description, channel_type, created_by, program_id, topic) VALUES
 ('b0000011-0000-4000-8000-000000000001','paerid-equipe','Coordination de l''équipe PAERID','public','de31defb-e72f-4830-8338-f772322df0ef','a5749529-bdc8-4cc3-984b-8c415ba0c9dc','Comité de sélection cohorte 2')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.channel_members (id, channel_id, user_id, role) VALUES
 ('b0000012-0000-4000-8000-000000000001','b0000011-0000-4000-8000-000000000001','de31defb-e72f-4830-8338-f772322df0ef','admin'),
 ('b0000012-0000-4000-8000-000000000002','b0000011-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000006','member')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.channel_messages (id, channel_id, sender_id, content, created_at) VALUES
 ('b0000013-0000-4000-8000-000000000001','b0000011-0000-4000-8000-000000000001','a0000001-0000-4000-8000-000000000006','Les 18 dossiers de la cohorte 2 sont complets. Je prépare la grille d''évaluation.','2026-12-12 10:05+00'),
 ('b0000013-0000-4000-8000-000000000002','b0000011-0000-4000-8000-000000000001','de31defb-e72f-4830-8338-f772322df0ef','Merci. Envoie-la au comité avant le 8 janvier.','2026-12-12 11:20+00')
ON CONFLICT (id) DO NOTHING;
