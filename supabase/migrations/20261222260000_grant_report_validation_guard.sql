-- Rapports financiers des subventions : seule l'équipe du programme valide/rejette
-- et renseigne les montants validés et reçus (le chef de projet déclare et soumet).
CREATE OR REPLACE FUNCTION public.tg_guard_grant_report_validation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin_or_coordinator(auth.uid()) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('validated','rejected') OR COALESCE(NEW.amount_validated, 0) <> 0 OR COALESCE(NEW.amount_received, 0) <> 0 THEN
      RAISE EXCEPTION 'La validation d''un rapport est réservée à l''équipe du programme' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status IN ('validated','rejected') THEN
    RAISE EXCEPTION 'Rapport déjà traité : modification réservée à l''équipe du programme' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IN ('validated','rejected')
     OR NEW.amount_validated IS DISTINCT FROM OLD.amount_validated
     OR NEW.amount_received IS DISTINCT FROM OLD.amount_received THEN
    RAISE EXCEPTION 'La validation d''un rapport est réservée à l''équipe du programme' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$fn$;

DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_guard_grant_report_validation'
                 AND tgrelid = 'public.grant_reports'::regclass) THEN
    CREATE TRIGGER trg_guard_grant_report_validation
      BEFORE INSERT OR UPDATE ON public.grant_reports
      FOR EACH ROW EXECUTE FUNCTION public.tg_guard_grant_report_validation();
  END IF;
END $do$;
