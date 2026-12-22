-- CRM / comptabilité :
-- 1) une facture émise, payée (même partiellement) ou comptabilisée ne se supprime pas : on émet un avoir ;
-- 2) l'écriture de règlement reprend le n° de facture quand la référence de paiement est vide.
CREATE OR REPLACE FUNCTION public.tg_guard_crm_invoice_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF COALESCE(OLD.is_demo, false) THEN RETURN OLD; END IF;
  IF OLD.status NOT IN ('brouillon', 'annulee') OR COALESCE(OLD.amount_paid, 0) > 0 THEN
    RAISE EXCEPTION 'Facture % émise ou réglée : elle ne peut pas être supprimée. Créez un avoir pour l''annuler.', OLD.invoice_number
      USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$fn$;

DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_guard_crm_invoice_delete'
                 AND tgrelid = 'public.crm_invoices'::regclass) THEN
    CREATE TRIGGER trg_guard_crm_invoice_delete
      BEFORE DELETE ON public.crm_invoices
      FOR EACH ROW EXECUTE FUNCTION public.tg_guard_crm_invoice_delete();
  END IF;
END $do$;

CREATE OR REPLACE FUNCTION public.acc_auto_payment_entry()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE inv public.crm_invoices; e uuid; j uuid; fy uuid; amt numeric;
BEGIN
  IF COALESCE(NEW.is_demo,false) THEN RETURN NEW; END IF;
  SELECT * INTO inv FROM public.crm_invoices WHERE id = NEW.invoice_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  fy := public.acc_open_fy(NEW.payment_date);
  IF fy IS NULL THEN RETURN NEW; END IF;
  amt := NEW.amount * COALESCE(inv.exchange_rate,1);
  IF amt <= 0 THEN RETURN NEW; END IF;
  SELECT id INTO j FROM public.accounting_journals WHERE code = CASE WHEN NEW.payment_method IN ('especes','cash','caisse') THEN 'CA' ELSE 'BQ' END;
  INSERT INTO public.accounting_entries(entry_date, fiscal_year_id, journal_id, label, piece_ref, project_id, grant_id, source_type, source_id, status, currency, created_by)
  VALUES (NEW.payment_date, fy, j, 'Règlement ' || inv.invoice_number, COALESCE(NULLIF(btrim(NEW.reference), ''), inv.invoice_number), inv.project_id, inv.grant_id, 'crm_payment', NEW.id, 'draft', 'XOF', NEW.recorded_by)
  RETURNING id INTO e;
  IF inv.direction = 'emise' THEN
    INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label,third_party_id) VALUES
      (e,1,CASE WHEN NEW.payment_method IN ('especes','cash','caisse') THEN '5711' ELSE '5211' END,amt,0,'Encaissement',NULL),
      (e,2,'4111',0,amt,'Client',inv.contrepartie_id);
  ELSE
    INSERT INTO public.accounting_entry_lines(entry_id,line_no,account_code,debit,credit,label,third_party_id) VALUES
      (e,1,'4011',amt,0,'Fournisseur',inv.contrepartie_id),
      (e,2,CASE WHEN NEW.payment_method IN ('especes','cash','caisse') THEN '5711' ELSE '5211' END,0,amt,'Décaissement',NULL);
  END IF;
  RETURN NEW;
END $function$;
