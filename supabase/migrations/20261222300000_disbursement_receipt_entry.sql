-- Réception d'une tranche de subvention :
-- 1) la subvention passe « en décaissement » (elle restait en brouillon malgré des fonds reçus) ;
-- 2) une écriture de banque est générée en brouillon : 5211 Banque / 471 Fonds reçus du bailleur
--    (même schéma que la tranche PAERID déjà comptabilisée), convertie en FCFA au taux de la convention.
CREATE OR REPLACE FUNCTION public.tg_grant_disbursement_received()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  g public.grants; fy uuid; j uuid; e uuid; amt numeric; rate numeric; d date;
BEGIN
  IF NEW.status <> 'received' OR (TG_OP = 'UPDATE' AND OLD.status = 'received') THEN RETURN NEW; END IF;
  IF COALESCE(NEW.is_demo, false) THEN RETURN NEW; END IF;
  SELECT * INTO g FROM public.grants WHERE id = NEW.grant_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  IF g.status IN ('draft', 'active') THEN
    UPDATE public.grants SET status = 'disbursing' WHERE id = g.id;
  END IF;

  IF EXISTS (SELECT 1 FROM public.accounting_entries WHERE source_type = 'grant_disbursement' AND source_id = NEW.id) THEN
    RETURN NEW;
  END IF;
  rate := COALESCE(g.taux_change, CASE upper(COALESCE(g.currency, 'XOF')) WHEN 'XOF' THEN 1 WHEN 'EUR' THEN 655.957 END);
  amt := round(public.disbursement_committed_amount('received', NEW.amount_requested, NEW.amount_approved, NEW.amount_received) * COALESCE(rate, 0));
  d := COALESCE(NEW.received_at::date, current_date);
  fy := public.acc_open_fy(d);
  IF fy IS NULL OR amt <= 0 THEN RETURN NEW; END IF;
  SELECT id INTO j FROM public.accounting_journals WHERE code = 'BQ';
  INSERT INTO public.accounting_entries(entry_date, fiscal_year_id, journal_id, label, piece_ref, project_id, grant_id, source_type, source_id, status, currency, created_by)
  VALUES (d, fy, j, 'Tranche ' || COALESCE(NEW.tranche_number::text, '') || ' reçue — ' || COALESCE(g.code, g.name),
          'TR-' || COALESCE(g.code, left(g.id::text, 8)) || '-' || COALESCE(NEW.tranche_number::text, left(NEW.id::text, 4)),
          g.project_id, g.id, 'grant_disbursement', NEW.id, 'draft', 'XOF', auth.uid())
  RETURNING id INTO e;
  INSERT INTO public.accounting_entry_lines(entry_id, line_no, account_code, debit, credit, label) VALUES
    (e, 1, '5211', amt, 0, 'Fonds reçus du bailleur'),
    (e, 2, '471', 0, amt, 'Fonds de subvention à affecter');
  RETURN NEW;
END;
$fn$;

DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_grant_disbursement_received'
                 AND tgrelid = 'public.grant_disbursements'::regclass) THEN
    CREATE TRIGGER trg_grant_disbursement_received
      AFTER INSERT OR UPDATE OF status ON public.grant_disbursements
      FOR EACH ROW EXECUTE FUNCTION public.tg_grant_disbursement_received();
  END IF;
END $do$;
