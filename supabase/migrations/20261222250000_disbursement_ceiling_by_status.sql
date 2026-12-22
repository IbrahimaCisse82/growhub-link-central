-- Plafond des décaissements : montant engagé selon le statut de la tranche
-- (une tranche en attente a amount_received = 0, et non NULL : COALESCE seul la sous-estimait).
CREATE OR REPLACE FUNCTION public.disbursement_committed_amount(_status text, _req numeric, _app numeric, _rec numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT CASE
    WHEN _status = 'rejected' THEN 0
    WHEN _status = 'received' THEN COALESCE(NULLIF(_rec, 0), _app, _req, 0)
    WHEN _status = 'approved' THEN COALESCE(NULLIF(_app, 0), _req, 0)
    ELSE COALESCE(_req, 0)
  END;
$fn$;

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
  SELECT COALESCE(SUM(public.disbursement_committed_amount(d.status, d.amount_requested, d.amount_approved, d.amount_received)), 0)
    INTO _others
    FROM public.grant_disbursements d
   WHERE d.grant_id = NEW.grant_id AND d.id <> NEW.id;
  _mine := public.disbursement_committed_amount(NEW.status, NEW.amount_requested, NEW.amount_approved, NEW.amount_received);
  IF _others + _mine > _total THEN
    RAISE EXCEPTION 'Montant trop élevé : il reste % % disponibles sur cette subvention (total %).',
      to_char(GREATEST(_total - _others, 0), 'FM999G999G999G990'), _cur, to_char(_total, 'FM999G999G999G990')
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$fn$;
