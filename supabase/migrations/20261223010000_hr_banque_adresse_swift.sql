-- Coordonnées bancaires complètes : pays et adresse de la banque, code SWIFT/BIC (virements, y compris internationaux)
ALTER TABLE public.hr_employees
  ADD COLUMN IF NOT EXISTS banque_pays text,
  ADD COLUMN IF NOT EXISTS banque_adresse text,
  ADD COLUMN IF NOT EXISTS swift text;

COMMENT ON COLUMN public.hr_employees.swift IS 'Code SWIFT/BIC (8 ou 11 caractères, sans espaces), contrôlé par l''application';

-- Anonymisation : toutes les coordonnées bancaires sont effacées
CREATE OR REPLACE FUNCTION public.tg_hr_employee_anonymize_bank()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.is_anonymized AND NOT COALESCE(OLD.is_anonymized, false) THEN
    NEW.banque := NULL; NEW.rib := NULL; NEW.titulaire_compte := NULL;
    NEW.banque_pays := NULL; NEW.banque_adresse := NULL; NEW.swift := NULL;
  END IF;
  RETURN NEW;
END $$;
