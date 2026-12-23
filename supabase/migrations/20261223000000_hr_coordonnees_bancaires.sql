-- Coordonnées bancaires des salariés pour le virement des salaires (CSV bancaire et ordre de virement).
-- Lecture limitée par les règles existantes de hr_employees (RH, coordination, le salarié pour sa propre fiche).
ALTER TABLE public.hr_employees
  ADD COLUMN IF NOT EXISTS banque text,
  ADD COLUMN IF NOT EXISTS rib text,
  ADD COLUMN IF NOT EXISTS titulaire_compte text;

COMMENT ON COLUMN public.hr_employees.rib IS 'RIB UEMOA (24 caractères) ou IBAN, sans espaces, contrôlé par l''application';

-- Anonymisation (droit à l'effacement) : les coordonnées bancaires sont effacées avec la fiche
CREATE OR REPLACE FUNCTION public.tg_hr_employee_anonymize_bank()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.is_anonymized AND NOT COALESCE(OLD.is_anonymized, false) THEN
    NEW.banque := NULL; NEW.rib := NULL; NEW.titulaire_compte := NULL;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_hr_employee_anonymize_bank ON public.hr_employees;
CREATE TRIGGER trg_hr_employee_anonymize_bank BEFORE UPDATE OF is_anonymized ON public.hr_employees
  FOR EACH ROW EXECUTE FUNCTION public.tg_hr_employee_anonymize_bank();
