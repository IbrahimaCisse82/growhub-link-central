-- Écriture de paie ventilée (SYSCOHADA révisé, Sénégal), générée à la validation de la paie.
-- Avant : 6611 brut / 422 net / 4311 « retenues » en bloc — les indemnités non imposables
-- (transport, panier…) versées dans le net n'apparaissaient pas, l'IR était confondu avec
-- les cotisations sociales et la CFCE (taxe) passée en charges sociales.
ALTER TABLE public.hr_payroll_runs ADD COLUMN IF NOT EXISTS accounting_totals jsonb;

INSERT INTO public.accounting_accounts (code, label, account_class, parent_code, level, nature, is_detail, is_active)
SELECT v.code, v.label, v.cls, v.parent, 3, v.nature, true, true
FROM (VALUES
  ('6618', 'Autres rémunérations directes (indemnités non imposables)', 6, '661', 'Charges'),
  ('4472', 'Impôts et taxes assis sur les salaires (CFCE)', 4, '447',
     (SELECT nature FROM public.accounting_accounts WHERE code = '4471'))
) AS v(code, label, cls, parent, nature)
WHERE NOT EXISTS (SELECT 1 FROM public.accounting_accounts a WHERE a.code = v.code);

CREATE OR REPLACE FUNCTION public.acc_auto_payroll_entry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  e uuid; j uuid; fy uuid; d date; ret numeric; m int;
  t jsonb := NEW.accounting_totals;
  brut numeric; indem numeric; imp numeric; ipres_s numeric; ipm_s numeric; av numeric;
  ipres_p numeric; ipm_p numeric; css numeric; cfce numeric; net_line numeric; n int := 0;
BEGIN
  IF NEW.status <> 'validated' OR OLD.status = 'validated' THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_entries WHERE source_type='payroll_run' AND source_id=NEW.id) THEN RETURN NEW; END IF;
  m := NEW.mois + 1; -- mois enregistré de 0 à 11 par l'application
  d := (make_date(NEW.annee, m, 1) + interval '1 month - 1 day')::date;
  fy := public.acc_open_fy(d);
  IF fy IS NULL OR COALESCE(NEW.total_brut,0) <= 0 THEN RETURN NEW; END IF;
  SELECT id INTO j FROM public.accounting_journals WHERE code='PA';
  INSERT INTO public.accounting_entries(entry_date, fiscal_year_id, journal_id, label, piece_ref, source_type, source_id, status, currency, created_by)
  VALUES (d, fy, j, 'Paie ' || lpad(m::text,2,'0') || '/' || NEW.annee, 'PAIE-' || NEW.annee || lpad(m::text,2,'0'), 'payroll_run', NEW.id, 'draft', 'XOF', NEW.validated_by)
  RETURNING id INTO e;

  IF t IS NULL THEN
    -- Paie ancienne sans ventilation mémorisée : écriture simplifiée.
    ret := GREATEST(NEW.total_brut - NEW.total_net, 0);
    INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES
      (e,1,'6611',NEW.total_brut,0,'Salaires bruts'),
      (e,2,'422',0,NEW.total_net,'Salaires nets à payer');
    IF ret > 0 THEN INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,3,'4311',0,ret,'Retenues salariales'); END IF;
    IF COALESCE(NEW.total_charges,0) > 0 THEN
      INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES
        (e,4,'6641',NEW.total_charges,0,'Charges patronales'),
        (e,5,'4311',0,NEW.total_charges,'Organismes sociaux — part patronale');
    END IF;
    RETURN NEW;
  END IF;

  brut := COALESCE((t->>'brut')::numeric, NEW.total_brut);
  indem := COALESCE((t->>'indemnites')::numeric, 0);
  imp := COALESCE((t->>'impots')::numeric, 0);
  ipres_s := COALESCE((t->>'ipres_s')::numeric, 0);
  ipm_s := COALESCE((t->>'ipm_s')::numeric, 0);
  av := COALESCE((t->>'avances')::numeric, 0);
  ipres_p := COALESCE((t->>'ipres_p')::numeric, 0);
  ipm_p := COALESCE((t->>'ipm_p')::numeric, 0);
  css := COALESCE((t->>'css')::numeric, 0);
  cfce := COALESCE((t->>'cfce')::numeric, 0);
  -- Net à payer = solde, ce qui garantit l'équilibre malgré les arrondis.
  net_line := brut + indem - imp - ipres_s - ipm_s - av;

  n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'6611',brut,0,'Salaires bruts');
  IF indem > 0 THEN n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'6618',indem,0,'Indemnités non imposables (transport, panier, km)'); END IF;
  IF imp > 0 THEN n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'4471',0,imp,'Impôts retenus à la source (IR, TRIMF, BRS)'); END IF;
  IF ipres_s > 0 THEN n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'432',0,ipres_s,'IPRES — part salariale'); END IF;
  IF ipm_s > 0 THEN n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'433',0,ipm_s,'IPM — part salariale'); END IF;
  IF av > 0 THEN n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'421',0,av,'Avances et retenues diverses récupérées'); END IF;
  n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'422',0,net_line,'Salaires nets à payer');
  IF ipres_p + ipm_p + css > 0 THEN
    n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'6641',ipres_p + ipm_p + css,0,'Charges sociales patronales');
    IF ipres_p > 0 THEN n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'432',0,ipres_p,'IPRES — part patronale'); END IF;
    IF ipm_p > 0 THEN n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'433',0,ipm_p,'IPM — part patronale'); END IF;
    IF css > 0 THEN n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'4311',0,css,'CSS — prestations familiales et accidents du travail'); END IF;
  END IF;
  IF cfce > 0 THEN
    n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'641',cfce,0,'CFCE — contribution forfaitaire employeur');
    n := n + 1; INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label) VALUES (e,n,'4472',0,cfce,'CFCE à reverser');
  END IF;
  RETURN NEW;
END $function$;
