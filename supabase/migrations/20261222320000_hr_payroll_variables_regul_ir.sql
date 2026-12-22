-- Régularisation d'IR du mois (moteur G-SenPaie) : + complément retenu, − trop-perçu remboursé.
ALTER TABLE public.hr_payroll_variables ADD COLUMN IF NOT EXISTS regul_ir numeric NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.hr_payroll_variables.regul_ir IS 'Régularisation IR du mois (+ complément, − remboursement), remise à zéro chaque mois (variable mensuelle).';
COMMENT ON COLUMN public.hr_payroll_variables.primes_exceptionnelles IS 'Gratification / 13e mois : soumise aux cotisations et à l''IR sans annualisation.';
