-- Corrections relevées pendant la recette à l'écran (paie, coûts par projet, trésorerie).
--
-- 1. Mois de paie : l'application enregistre le mois de 0 (janvier) à 11 (décembre).
--    La base le lisait de 1 à 12 : la paie de décembre était passée au 30 novembre
--    (« Paie 11/2026 »), et la paie de janvier (mois 0) faisait échouer la validation,
--    ainsi que les vues de coûts et de trésorerie (make_date refuse le mois 0).
-- 2. Bons de commande : les vues filtraient sur des statuts anglais (sent, received…)
--    alors que la base utilise les statuts français (envoye, recu…) : aucun bon de commande
--    n'apparaissait dans les coûts par projet ni dans la trésorerie prévisionnelle.
-- 3. Tranches de subvention : additionnées comme des francs CFA quelle que soit la devise de
--    la convention ; elles sont maintenant converties au taux de la convention (parité fixe
--    pour l'euro).

CREATE OR REPLACE FUNCTION public.acc_auto_payroll_entry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE e uuid; j uuid; fy uuid; d date; ret numeric; m int;
BEGIN
  IF NEW.status <> 'validated' OR OLD.status = 'validated' THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_entries WHERE source_type='payroll_run' AND source_id=NEW.id) THEN RETURN NEW; END IF;
  m := NEW.mois + 1; -- mois enregistré de 0 à 11 par l'application
  d := (make_date(NEW.annee, m, 1) + interval '1 month - 1 day')::date;
  fy := public.acc_open_fy(d);
  IF fy IS NULL OR COALESCE(NEW.total_brut,0) <= 0 THEN RETURN NEW; END IF;
  ret := GREATEST(NEW.total_brut - NEW.total_net, 0);
  SELECT id INTO j FROM public.accounting_journals WHERE code='PA';
  INSERT INTO public.accounting_entries(entry_date, fiscal_year_id, journal_id, label, piece_ref, source_type, source_id, status, currency, created_by)
  VALUES (d, fy, j, 'Paie ' || lpad(m::text,2,'0') || '/' || NEW.annee, 'PAIE-' || NEW.annee || lpad(m::text,2,'0'), 'payroll_run', NEW.id, 'draft', 'XOF', NEW.validated_by)
  RETURNING id INTO e;
  INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES
    (e,1,'6611',NEW.total_brut,0,'Salaires bruts'),
    (e,2,'422',0,NEW.total_net,'Salaires nets à payer');
  IF ret > 0 THEN INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,3,'4311',0,ret,'Retenues salariales (IPRES, CSS, IR à ventiler vers 447)'); END IF;
  IF COALESCE(NEW.total_charges,0) > 0 THEN
    INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES
      (e,4,'6641',NEW.total_charges,0,'Charges patronales'),
      (e,5,'4311',0,NEW.total_charges,'Organismes sociaux — part patronale');
  END IF;
  RETURN NEW;
END $function$;

-- Écritures de paie déjà générées avec le mauvais mois (brouillons uniquement) : remises au bon mois.
UPDATE public.accounting_entries e
   SET entry_date = (make_date(r.annee, r.mois + 1, 1) + interval '1 month - 1 day')::date,
       label = 'Paie ' || lpad((r.mois + 1)::text, 2, '0') || '/' || r.annee,
       piece_ref = 'PAIE-' || r.annee || lpad((r.mois + 1)::text, 2, '0')
  FROM public.hr_payroll_runs r
 WHERE e.source_type = 'payroll_run' AND e.source_id = r.id AND e.status <> 'validee'
   AND e.piece_ref = 'PAIE-' || r.annee || lpad(r.mois::text, 2, '0');

CREATE OR REPLACE VIEW public.cost_imputation_consolidated
WITH (security_invoker = on) AS
 SELECT 'payroll'::text AS source,
    p.project_id,
    p.employee_id::text AS subject_id,
    p.mois + 1 AS month,
    p.annee AS year,
    make_date(p.annee, p.mois + 1, 1) AS occurred_on,
    COALESCE(p.net_total, 0::numeric) + COALESCE(p.employer_charges, 0::numeric) AS amount,
    'XOF'::text AS currency,
    p.id AS source_id
   FROM hr_payslips p
  WHERE p.project_id IS NOT NULL
UNION ALL
 SELECT 'expense'::text AS source,
    el.project_id,
    el.report_id::text AS subject_id,
    EXTRACT(month FROM el.expense_date)::integer AS month,
    EXTRACT(year FROM el.expense_date)::integer AS year,
    el.expense_date AS occurred_on,
    el.amount,
    COALESCE(el.currency, 'XOF'::text) AS currency,
    el.id AS source_id
   FROM hr_expense_lines el
     JOIN hr_expense_reports er ON er.id = el.report_id
  WHERE el.project_id IS NOT NULL AND (er.status::text = ANY (ARRAY['approved'::text, 'reimbursed'::text]))
UNION ALL
 SELECT 'purchase_order'::text AS source,
    po.project_id,
    po.id::text AS subject_id,
    EXTRACT(month FROM po.issue_date)::integer AS month,
    EXTRACT(year FROM po.issue_date)::integer AS year,
    po.issue_date AS occurred_on,
    po.total AS amount,
    COALESCE(po.currency, 'XOF'::text) AS currency,
    po.id AS source_id
   FROM purchase_orders po
  WHERE po.project_id IS NOT NULL AND (po.status::text = ANY (ARRAY['envoye'::text, 'confirme'::text, 'recu_partiel'::text, 'recu'::text]))
UNION ALL
 SELECT 'invoice'::text AS source,
    ci.project_id,
    ci.id::text AS subject_id,
    EXTRACT(month FROM ci.issue_date)::integer AS month,
    EXTRACT(year FROM ci.issue_date)::integer AS year,
    ci.issue_date AS occurred_on,
    ci.total AS amount,
    COALESCE(ci.currency, 'XOF'::text) AS currency,
    ci.id AS source_id
   FROM crm_invoices ci
  WHERE ci.project_id IS NOT NULL AND ci.direction::text = 'recue'::text AND (ci.status::text = ANY (ARRAY['payee'::text, 'payee_partiel'::text]));

CREATE OR REPLACE VIEW public.treasury_consolidated
WITH (security_invoker = on) AS
 SELECT 'grant_disbursement'::text AS source,
    gd.id AS source_id,
    g.project_id,
    NULL::uuid AS program_id,
    'in'::text AS direction,
    round(COALESCE(gd.amount_received, gd.amount_approved, gd.amount_requested, 0::numeric)
      * COALESCE(g.taux_change, CASE upper(COALESCE(g.currency, 'XOF')) WHEN 'XOF' THEN 1 WHEN 'EUR' THEN 655.957 END, 1)) AS amount_xof,
    COALESCE(gd.received_at::date, gd.approved_at::date, gd.requested_at::date) AS occurred_on,
    'Tranche subvention '::text || COALESCE(g.name, ''::text) AS label,
        CASE
            WHEN gd.received_at IS NOT NULL THEN 'realized'::text
            ELSE 'planned'::text
        END AS status
   FROM grant_disbursements gd
     JOIN grants g ON g.id = gd.grant_id
  WHERE COALESCE(gd.amount_received, gd.amount_approved, gd.amount_requested, 0::numeric) > 0::numeric
UNION ALL
 SELECT 'invoice_in'::text AS source,
    ci.id AS source_id,
    ci.project_id,
    NULL::uuid AS program_id,
    'in'::text AS direction,
    COALESCE(ci.amount_paid, 0::numeric) AS amount_xof,
    COALESCE(ci.paid_at::date, ci.due_date, ci.issue_date) AS occurred_on,
    'Facture émise '::text || COALESCE(ci.invoice_number, ''::text) AS label,
        CASE
            WHEN ci.status::text = 'payee'::text THEN 'realized'::text
            WHEN ci.status::text = 'payee_partiel'::text THEN 'partial'::text
            ELSE 'planned'::text
        END AS status
   FROM crm_invoices ci
  WHERE ci.direction::text = 'emise'::text
UNION ALL
 SELECT 'invoice_out'::text AS source,
    ci.id AS source_id,
    ci.project_id,
    NULL::uuid AS program_id,
    'out'::text AS direction,
    COALESCE(ci.total, 0::numeric) AS amount_xof,
    COALESCE(ci.paid_at::date, ci.due_date, ci.issue_date) AS occurred_on,
    'Facture fournisseur '::text || COALESCE(ci.invoice_number, ''::text) AS label,
        CASE
            WHEN ci.status::text = 'payee'::text THEN 'realized'::text
            ELSE 'planned'::text
        END AS status
   FROM crm_invoices ci
  WHERE ci.direction::text = 'recue'::text
UNION ALL
 SELECT 'payroll'::text AS source,
    hp.id AS source_id,
    NULL::uuid AS project_id,
    NULL::uuid AS program_id,
    'out'::text AS direction,
    COALESCE(hp.net_total, 0::numeric) AS amount_xof,
    make_date(hp.annee, hp.mois + 1, 28) AS occurred_on,
    'Salaire net'::text AS label,
        CASE
            WHEN (EXISTS ( SELECT 1
               FROM hr_payroll_runs r
              WHERE r.id = hp.payroll_run_id AND r.status = 'closed'::hr_payroll_run_status)) THEN 'realized'::text
            ELSE 'planned'::text
        END AS status
   FROM hr_payslips hp
UNION ALL
 SELECT 'purchase_order'::text AS source,
    po.id AS source_id,
    po.project_id,
    NULL::uuid AS program_id,
    'out'::text AS direction,
    COALESCE(po.total, 0::numeric) AS amount_xof,
    COALESCE(po.expected_delivery_date, po.issue_date) AS occurred_on,
    'Bon de commande '::text || COALESCE(po.po_number, ''::text) AS label,
        CASE
            WHEN po.status::text = 'recu'::text THEN 'realized'::text
            ELSE 'planned'::text
        END AS status
   FROM purchase_orders po
  WHERE po.status::text = ANY (ARRAY['envoye'::text, 'confirme'::text, 'recu_partiel'::text, 'recu'::text])
UNION ALL
 SELECT 'expense'::text AS source,
    er.id AS source_id,
    NULL::uuid AS project_id,
    NULL::uuid AS program_id,
    'out'::text AS direction,
    COALESCE(er.total_amount, 0::numeric) AS amount_xof,
    COALESCE(er.reimbursed_at::date, er.submitted_at::date, CURRENT_DATE) AS occurred_on,
    'Note de frais '::text || COALESCE(er.title, ''::text) AS label,
        CASE
            WHEN er.status::text = 'reimbursed'::text THEN 'realized'::text
            ELSE 'planned'::text
        END AS status
   FROM hr_expense_reports er
  WHERE er.status::text = ANY (ARRAY['approved'::text, 'approved_l1'::text, 'reimbursed'::text]);
