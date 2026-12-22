-- Décaissements : la somme des tranches (hors rejetées) ne peut pas dépasser le montant de la subvention.
CREATE OR REPLACE FUNCTION public.tg_guard_disbursement_ceiling()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  _total numeric;
  _others numeric;
  _mine numeric;
  _cur text;
BEGIN
  IF NEW.status = 'rejected' THEN RETURN NEW; END IF;
  SELECT amount_total, COALESCE(currency, '') INTO _total, _cur FROM public.grants WHERE id = NEW.grant_id;
  IF _total IS NULL OR _total <= 0 THEN RETURN NEW; END IF;
  SELECT COALESCE(SUM(COALESCE(d.amount_received, d.amount_approved, d.amount_requested, 0)), 0) INTO _others
    FROM public.grant_disbursements d
   WHERE d.grant_id = NEW.grant_id AND d.id <> NEW.id AND d.status <> 'rejected';
  _mine := COALESCE(NEW.amount_received, NEW.amount_approved, NEW.amount_requested, 0);
  IF _others + _mine > _total THEN
    RAISE EXCEPTION 'Montant trop élevé : il reste % % disponibles sur cette subvention (total %).',
      to_char(GREATEST(_total - _others, 0), 'FM999G999G999G990'), _cur, to_char(_total, 'FM999G999G999G990')
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$fn$;

DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_guard_disbursement_ceiling'
                 AND tgrelid = 'public.grant_disbursements'::regclass) THEN
    CREATE TRIGGER trg_guard_disbursement_ceiling
      BEFORE INSERT OR UPDATE OF amount_requested, amount_approved, amount_received, status ON public.grant_disbursements
      FOR EACH ROW EXECUTE FUNCTION public.tg_guard_disbursement_ceiling();
  END IF;
END $do$;
