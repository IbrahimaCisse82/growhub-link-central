-- Paie : vérifier qu'un exercice comptable ouvert couvre le mois avant de valider ou clôturer.
-- Sans exercice ouvert, acc_auto_payroll_entry ne génère aucune écriture (silencieusement) :
-- l'application refuse donc la validation tant que l'exercice n'est pas ouvert.
-- SECURITY DEFINER : le gestionnaire RH n'a pas forcément accès en lecture à la comptabilité.
CREATE OR REPLACE FUNCTION public.payroll_fiscal_year_open(_mois integer, _annee integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.acc_open_fy(((make_date(_annee, _mois + 1, 1) + interval '1 month - 1 day')::date)) IS NOT NULL
$$;
REVOKE EXECUTE ON FUNCTION public.payroll_fiscal_year_open(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payroll_fiscal_year_open(integer, integer) TO authenticated;
