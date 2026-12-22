-- Parts fiscales (CGI) : demi-part pour conjoint sans revenus, plafond de 1,5 part pour les non-résidents.
ALTER TABLE public.hr_employees
  ADD COLUMN IF NOT EXISTS conjoint_sans_revenu boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS non_resident boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.hr_employees.conjoint_sans_revenu IS 'Conjoint(e) sans revenus imposables : demi-part fiscale supplémentaire (CGI). Non déclaré = pas de demi-part.';
COMMENT ON COLUMN public.hr_employees.non_resident IS 'Non-résident fiscal : 1,5 part au maximum (CGI).';
